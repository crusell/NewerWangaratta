import { DurableObject } from 'cloudflare:workers';
import { CLOSE_REJECTED, CODE_ALPHABET, CODE_LENGTH, CODE_PATTERN, MAX_SCENARIO, parseClientMessage } from '../src/net/protocol';
import type { ServerMessage } from '../src/net/protocol';
import { createRoom, disconnect, handle, join, seatOf } from '../src/net/room';
import type { Room, RoomResult, Seat } from '../src/net/room';

interface Env { ROOMS: DurableObjectNamespace<GameRoom>; CREATE_LIMIT: RateLimit; JOIN_LIMIT: RateLimit }

/** `connected` sparas inte: det avgörs av vilka socketar som lever. */
type StoredRoom = Omit<Room, 'seats'> & { seats: Omit<Seat, 'connected'>[] };

const ROOM_TTL = 30 * 24 * 60 * 60 * 1000; // pausade partier ligger kvar i 30 dagar
const CREATE_ATTEMPTS = 5;
const MAX_SOCKETS = 12; // anslutningar med plats: fyra spelare med några flikar var
const MAX_UNJOINED = 4; // anslutningar som ännu inte skickat join
const JOIN_DEADLINE = 5000; // så länge får en ny anslutning på sig att skicka join
const HARD_CAP = MAX_SOCKETS + 2 * MAX_UNJOINED; // tak för alla socketar, även de som håller på att stängas
const CLOSE_RETRY = 1013; // "försök igen senare": klienten återansluter

const jsonError = (status: number, error: string) => Response.json({ error }, { status });

const randomCode = () =>
  [...crypto.getRandomValues(new Uint8Array(CODE_LENGTH))].map(b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';

    if (pathname === '/api/rooms') {
      if (request.method !== 'POST') return jsonError(405, 'methodNotAllowed');
        if (!(await env.CREATE_LIMIT.limit({ key: ip })).success) return jsonError(429, 'createFailed');
      for (let i = 0; i < CREATE_ATTEMPTS; i++) {
        const code = randomCode();
        if (await env.ROOMS.getByName(code).create(code)) return Response.json({ code }, { status: 201 });
      }
      return jsonError(503, 'createFailed');
    }

    const code = pathname.match(/^\/api\/rooms\/([^/]+)\/ws$/)?.[1].toUpperCase();
    if (!code) return jsonError(404, 'notFound');
    if (!CODE_PATTERN.test(code)) return jsonError(404, 'roomNotFound');
    // Bromsar gissning av rumskoder och anslutningsstormar.
    if (!(await env.JOIN_LIMIT.limit({ key: ip })).success) return jsonError(429, 'roomFull');
    return env.ROOMS.getByName(code).fetch(request);
  },
} satisfies ExportedHandler<Env>;

/** Ett rum. Varje socket bär spelarens token, inte platsindex: index kan ändras i lobbyn. */
export class GameRoom extends DurableObject<Env> {
  /** Skapar rummet; false om koden redan är upptagen. */
  async create(code: string): Promise<boolean> {
    if (await this.load()) return false;
    await this.save(createRoom(code));
    return true;
  }

  async fetch(request: Request): Promise<Response> {
    if (!(await this.load())) return jsonError(404, 'roomNotFound');
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return jsonError(426, 'upgradeRequired');
    // Anslutningar utan plats får inte tränga undan spelarna: de som inte skickat join i tid stängs,
    // och en nyss ansluten spelare rörs inte.
    const all = this.ctx.getWebSockets();
    const open = all.filter(ws => ws.readyState === WebSocket.OPEN);
    const unjoined = open.filter(ws => !tokenOf(ws));
    const now = Date.now();
    for (const ws of unjoined) if (now - acceptedAt(ws) > JOIN_DEADLINE) ws.close(CLOSE_RETRY, 'joinTimeout');
    const waiting = unjoined.filter(ws => now - acceptedAt(ws) <= JOIN_DEADLINE).length;
    if (waiting >= MAX_UNJOINED || open.length - unjoined.length >= MAX_SOCKETS || all.length >= HARD_CAP) return jsonError(429, 'roomFull');
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(now);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const msg = parseClientMessage(raw);
    if (!msg) return send(ws, { type: 'error', code: 'invalidMessage' });
    const room = await this.load();
    if (!room) return ws.close(CLOSE_REJECTED, 'roomNotFound');

    const token = tokenOf(ws);
    const seat = token ? seatOf(room, token) : -1;

    if (msg.type === 'join') {
      if (seat >= 0) return send(ws, { type: 'error', code: 'alreadyJoined' });
      const result = join(room, msg.name, msg.token, crypto.randomUUID());
      if ('error' in result) {
        send(ws, { type: 'error', code: result.error });
        return ws.close(CLOSE_REJECTED, result.error);
      }
      ws.serializeAttachment(result.token);
      return this.commit(room, result);
    }

    if (seat < 0) return send(ws, { type: 'error', code: 'notJoined' });
    if (msg.type === 'leave') {
      ws.serializeAttachment(null);
      ws.close(1000);
    }
    const [entropy] = crypto.getRandomValues(new Int32Array(1));
    await this.commit(room, handle(room, seat, msg, 1 + Math.floor(Math.random() * MAX_SCENARIO), entropy));
  }

  async webSocketClose(ws: WebSocket) {
    await this.drop(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.drop(ws);
  }

  /** Inget har hänt på 30 dagar: släng rummet. */
  async alarm() {
    for (const ws of this.ctx.getWebSockets()) ws.close(CLOSE_REJECTED, 'roomNotFound');
    await this.ctx.storage.deleteAll();
  }

  private async drop(ws: WebSocket) {
    const token = tokenOf(ws);
    // Samma spelare kan ha en nyare anslutning (återanslutning eller en flik till).
    if (!token || this.sockets(token).some(other => other !== ws)) return;
    const room = await this.load();
    if (!room) return;
    const seat = seatOf(room, token);
    if (seat >= 0) await this.commit(room, disconnect(room, seat));
  }

  private sockets(token: string): WebSocket[] {
    return this.ctx.getWebSockets().filter(ws => ws.readyState === WebSocket.OPEN && tokenOf(ws) === token);
  }

  private async load(): Promise<Room | undefined> {
    const stored = await this.ctx.storage.get<StoredRoom>('room');
    return stored && {
      ...stored,
      seats: stored.seats.map(s => ({ ...s, connected: s.token === null || this.sockets(s.token).length > 0 })),
    };
  }

  private async save(room: Room) {
    const stored: StoredRoom = { ...room, seats: room.seats.map(({ connected, ...seat }) => seat) };
    await this.ctx.storage.put('room', stored);
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL);
  }

  /** Sparar rummet om det ändrades från `before` och skickar meddelandena. */
  private async commit(before: Room, { room, out }: RoomResult) {
    if (room !== before) await this.save(room);
    for (const { to, msg } of out) {
      for (const { token } of to === 'all' ? room.seats : [room.seats[to]]) {
        if (token) for (const ws of this.sockets(token)) send(ws, msg);
      }
    }
  }
}

/** Bilagan är spelarens token när platsen är tagen, annars tiden då anslutningen togs emot (null efter leave). */
const attachment = (ws: WebSocket) => ws.deserializeAttachment() as string | number | null;
const tokenOf = (ws: WebSocket) => { const a = attachment(ws); return typeof a === 'string' ? a : null; };
const acceptedAt = (ws: WebSocket) => { const a = attachment(ws); return typeof a === 'number' ? a : 0; };
const send = (ws: WebSocket, msg: ServerMessage) => ws.send(JSON.stringify(msg));
