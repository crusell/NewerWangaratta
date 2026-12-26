// Webbläsarklient för onlinespel. Inget UI.
import type { Action, GameEvent, GameState } from '../game/types';
import { CLOSE_REJECTED, SEAT_PROTOCOL } from './protocol';
import type { ClientMessage, ErrorCode, Goal, ServerMessage } from './protocol';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'closed';

export interface RoomHandlers {
  onLobby(lobby: Extract<ServerMessage, { type: 'lobby' }>): void;
  onResult(state: GameState, events: GameEvent[]): void;
  onSync(state: GameState): void;
  onError(code: ErrorCode): void;
  onConnection(status: ConnectionStatus): void;
}

export interface RoomConnection {
  /** Din plats (== spelarindex). Satt före första onLobby; kan ändras i lobbyn. */
  readonly you: number;
  setGoal(goal: Goal): void;
  /** Scenarionummer 1..999999, eller null för slumpat vid start. */
  setScenario(seed: number | null): void;
  addAI(): void;
  removeAI(): void;
  /** Tar bort en frånkopplad spelare ur lobbyn (bara värden). */
  kick(seat: number): void;
  start(): void;
  action(action: Action): void;
  skipAbsent(): void;
  /** Lämnar rummet och slutar återansluta. */
  leave(): void;
}

/** Nyckeln i localStorage för platsens hemliga token. */
export const tokenKey = (code: string) => `sju-hav:token:${code}`;

const MAX_DELAY = 10_000;

/** Skapar ett rum och returnerar koden. Kastar Error med en ErrorCode som message. */
export async function createRoom(turnstile: string): Promise<string> {
  const res = await fetch('/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ turnstile }) });
  if (!res.ok) throw new Error((res.status === 403 ? 'botCheck' : 'createFailed') satisfies ErrorCode);
  return (await res.json()).code;
}

/** `turnstile` är ett oanvänt Turnstile-bevis; det behövs bara när en ny plats tas. */
export function connectRoom(roomCode: string, name: string, handlers: RoomHandlers, turnstile?: string): RoomConnection {
  const code = roomCode.trim().toUpperCase();
  const path = `/api/rooms/${encodeURIComponent(code)}/ws`;
  let ws: WebSocket;
  let you = -1;
  let retries = 0;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const close = () => {
    closed = true;
    clearTimeout(timer);
    handlers.onConnection('closed');
  };

  const send = (msg: ClientMessage) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    else handlers.onError('offline');
  };

  const receive = (msg: ServerMessage) => {
    switch (msg.type) {
      case 'welcome':
        you = msg.you;
        retries = 0;
        try { localStorage.setItem(tokenKey(code), msg.token); } catch { /* blockerad lagring: spelet går, men platsen går inte att återta */ }
        return handlers.onConnection('connected');
      case 'lobby': return handlers.onLobby(msg);
      case 'result': return handlers.onResult(msg.state, msg.events);
      case 'sync': return handlers.onSync(msg.state);
      case 'error': return handlers.onError(msg.code);
    }
  };

  const open = () => {
    let opened = false;
    let token: string | undefined;
    try { token = localStorage.getItem(tokenKey(code)) ?? undefined; } catch { /* blockerad lagring */ }
    ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}${path}`, token ? [SEAT_PROTOCOL + token] : []);
    ws.onopen = () => {
      opened = true;
      send({ type: 'join', name, token, turnstile });
      turnstile = undefined; // gäller en gång; därefter finns platsens token
    };
    ws.onmessage = e => { if (!closed) receive(JSON.parse(e.data)); };
    ws.onclose = async e => {
      if (closed) return;
      if (e.code === CLOSE_REJECTED) return close();
      handlers.onConnection('reconnecting');
      // En misslyckad uppgradering döljer statuskoden, så fråga om rummet finns.
      const missing = !opened && await fetch(path).then(r => r.status === 404, () => false);
      if (closed) return;
      if (missing) {
        handlers.onError('roomNotFound');
        return close();
      }
      timer = setTimeout(open, Math.min(MAX_DELAY, 500 * 2 ** retries++));
    };
  };

  handlers.onConnection('connecting');
  open();

  return {
    get you() { return you; },
    setGoal: goal => send({ type: 'setGoal', goal }),
    setScenario: seed => send({ type: 'setScenario', seed }),
    addAI: () => send({ type: 'addAI' }),
    removeAI: () => send({ type: 'removeAI' }),
    kick: seat => send({ type: 'kick', seat }),
    start: () => send({ type: 'start' }),
    action: action => send({ type: 'action', action }),
    skipAbsent: () => send({ type: 'skipAbsent' }),
    leave() {
      if (closed) return;
      if (ws.readyState === WebSocket.OPEN) send({ type: 'leave' });
      close();
      ws.close();
    },
  };
}
