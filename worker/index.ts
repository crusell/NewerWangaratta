import { DurableObject } from 'cloudflare:workers';
import { CLOSE_REJECTED, CODE_ALPHABET, CODE_LENGTH, CODE_PATTERN, MAX_SCENARIO, MAX_TURNSTILE, SEAT_PROTOCOL, TURNSTILE_ACTION, parseClientMessage } from '../src/net/protocol';
import type { ServerMessage } from '../src/net/protocol';
import { createRoom, disconnect, handle, join, seatOf } from '../src/net/room';
import type { Room, RoomResult, Seat } from '../src/net/room';

interface Env {
  ROOMS: DurableObjectNamespace<GameRoom>;
  CREATE_LIMIT: RateLimit;
  JOIN_LIMIT: RateLimit;
  /** Hemlighet för Turnstile (wrangler secret; .dev.vars lokalt). */
  TURNSTILE_SECRET?: string;
  /** Kommaseparerade värdnamn som Turnstile-bevis får komma från. */
  TURNSTILE_HOSTNAMES?: string;
}

/** `connected` sparas inte: det avgörs av vilka socketar som lever. */
type StoredRoom = Omit<Room, 'seats'> & { seats: Omit<Seat, 'connected'>[] };

const ROOM_TTL = 30 * 24 * 60 * 60 * 1000; // pausade partier ligger kvar i 30 dagar
const CREATE_ATTEMPTS = 5;
const MAX_SOCKETS = 12; // anslutningar med plats: fyra spelare med några flikar var
const MAX_PER_SEAT = 3; // anslutningar per plats (flikar eller återanslutningar)
const MAX_UNJOINED = 4; // anslutningar som ännu inte skickat join
const JOIN_DEADLINE = 5000; // så länge får en ny anslutning på sig att skicka join
const HARD_CAP = MAX_SOCKETS + 2 * MAX_UNJOINED; // tak för alla socketar, även de som håller på att stängas
const CLOSE_RETRY = 1013; // "försök igen senare": klienten återansluter

const jsonError = (status: number, error: string) => Response.json({ error }, { status });

interface Siteverify { success: boolean; hostname?: string; action?: string; metadata?: { result_with_testing_key?: boolean } }

/**
 * Kontrollerar ett Turnstile-bevis hos Cloudflare. Allt som inte är ett tydligt godkännande räknas som underkänt.
 * Testnyckeln (bara lokalt) anger ingen åtgärd; Cloudflare markerar själv de svaren.
 */
async function isHuman(env: Env, token: unknown, ip?: string): Promise<boolean> {
  const hostnames = (env.TURNSTILE_HOSTNAMES ?? '').split(',').map(h => h.trim()).filter(Boolean);
  if (typeof token !== 'string' || !token || token.length > MAX_TURNSTILE || !env.TURNSTILE_SECRET || !hostnames.length) return false;
  try {
    const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
    if (ip) body.set('remoteip', ip);
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return false;
    const result = await res.json<Siteverify>();
    return result.success === true && hostnames.includes(result.hostname ?? '')
      && (result.action === TURNSTILE_ACTION || result.metadata?.result_with_testing_key === true);
  } catch {
    return false;
  }
}

const randomCode = () =>
  [...crypto.getRandomValues(new Uint8Array(CODE_LENGTH))].map(b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const ip = request.headers.get('CF-Connecting-IP') ?? undefined;
    const limitKey = ip ?? 'unknown';

    if (pathname === '/api/rooms') {
      if (request.method !== 'POST') return jsonError(405, 'methodNotAllowed');
        if (!(await env.CREATE_LIMIT.limit({ key: limitKey })).success) return jsonError(429, 'createFailed');
      const body = await request.json<{ turnstile?: unknown }>().catch(() => null);
      if (!(await isHuman(env, body?.turnstile, ip))) return jsonError(403, 'botCheck');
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
    if (!(await env.JOIN_LIMIT.limit({ key: limitKey })).success) return jsonError(429, 'roomFull');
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
    const room = await this.load();
    if (!room) return jsonError(404, 'roomNotFound');
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return jsonError(426, 'upgradeRequired');
    // Anslutningar utan plats får inte tränga undan spelarna: de som inte skickat join i tid stängs,
    // och en nyss ansluten spelare rörs inte.
    const all = this.ctx.getWebSockets();
    const open = all.filter(ws => ws.readyState === WebSocket.OPEN);
    const pending = open.filter(ws => !tokenOf(ws));
    const now = Date.now();
    for (const ws of pending) if (now - acceptedAt(ws) > JOIN_DEADLINE) ws.close(CLOSE_RETRY, 'joinTimeout');
    const unknown = pending.filter(ws => now - acceptedAt(ws) <= JOIN_DEADLINE && !claimOf(ws)).length;
    // Den som visar en plats token vid anslutningen släpps förbi kön för okända, så att de inte kan stänga ute spelarna.
    const protocol = request.headers.get('Sec-WebSocket-Protocol')?.split(',').map(p => p.trim()).find(p => p.startsWith(SEAT_PROTOCOL));
    const offered = protocol?.slice(SEAT_PROTOCOL.length);
    const claim = offered !== undefined && seatOf(room, offered) >= 0 ? offered : undefined;
    if (all.length >= HARD_CAP + MAX_SOCKETS) return jsonError(429, 'roomFull');
    if (claim) {
      // Varje plats får bara några anslutningar; den äldsta får ge plats åt den nya.
      // Stängande anslutningar räknas med i det hårda taket, så att en plats inte kan äta upp rummets utrymme.
      const held = (ws: WebSocket) => tokenOf(ws) === claim || claimOf(ws) === claim || pendingOf(ws)?.left === claim;
      if (all.filter(held).length >= 2 * MAX_PER_SEAT) return jsonError(429, 'roomFull');
      const mine = open.filter(held);
      if (mine.length >= MAX_PER_SEAT) mine[0].close(CLOSE_RETRY, 'tooManyForSeat');
    } else if (unknown >= MAX_UNJOINED || open.length - pending.length >= MAX_SOCKETS || all.length >= HARD_CAP) {
      return jsonError(429, 'roomFull');
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ at: now, claim } satisfies Pending);
    // Ett erbjudet underprotokoll måste bekräftas, annars avbryter webbläsaren anslutningen.
    return new Response(null, { status: 101, webSocket: client, headers: protocol ? { 'Sec-WebSocket-Protocol': protocol } : undefined });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const msg = parseClientMessage(raw);
    if (!msg) return send(ws, { type: 'error', code: 'invalidMessage' });
    let room = await this.load();
    if (!room) return ws.close(CLOSE_REJECTED, 'roomNotFound');

    let token = tokenOf(ws);
    let seat = token ? seatOf(room, token) : -1;

    // En ny plats kräver Turnstile; den som återkommer till sin plats har redan visat det.
    // Avgörs av om anslutningen har en giltig plats just nu: en token vars plats tagits bort räknas inte.
    if (msg.type === 'join' && seat < 0 && (msg.token === undefined || seatOf(room, msg.token) < 0)) {
      if (!(await isHuman(this.env, msg.turnstile))) {
        send(ws, { type: 'error', code: 'botCheck' });
        return ws.close(CLOSE_REJECTED, 'botCheck');
      }
      room = await this.load(); // andra meddelanden kan ha hunnit ändra rummet under kontrollen
      if (!room) return ws.close(CLOSE_REJECTED, 'roomNotFound');
      // The socket may have joined, left or closed while the check was pending.
      if (ws.readyState !== WebSocket.OPEN) return;
      token = tokenOf(ws);
      seat = token ? seatOf(room, token) : -1;
    }

    if (msg.type === 'join') {
      if (seat >= 0) return send(ws, { type: 'error', code: 'alreadyJoined' });
      const result = join(room, msg.name, msg.token, crypto.randomUUID());
      if ('error' in result) {
        send(ws, { type: 'error', code: result.error });
        return ws.close(CLOSE_REJECTED, result.error);
      }
      ws.serializeAttachment(result.token);
      const others = this.sockets(result.token).filter(other => other !== ws);
      if (others.length >= MAX_PER_SEAT) others[0].close(CLOSE_RETRY, 'tooManyForSeat');
      return this.commit(room, result);
    }

    if (seat < 0) return send(ws, { type: 'error', code: 'notJoined' });
    if (msg.type === 'leave') {
      // Platsen står kvar på anslutningen tills den är stängd, så att den räknas mot platsens tak.
      ws.serializeAttachment({ at: 0, left: token ?? undefined } satisfies Pending);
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
/** En anslutning som ännu inte skickat join: när den togs emot och vilken plats den säger sig ha. */
interface Pending { at: number; claim?: string; left?: string }
const attachment = (ws: WebSocket) => ws.deserializeAttachment() as string | Pending | null;
const tokenOf = (ws: WebSocket) => { const a = attachment(ws); return typeof a === 'string' ? a : null; };
const pendingOf = (ws: WebSocket) => { const a = attachment(ws); return a !== null && typeof a === 'object' ? a : undefined; };
const acceptedAt = (ws: WebSocket) => pendingOf(ws)?.at ?? 0;
const claimOf = (ws: WebSocket) => pendingOf(ws)?.claim;
const send = (ws: WebSocket, msg: ServerMessage) => ws.send(JSON.stringify(msg));
