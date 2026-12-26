// Ren rumslogik utan Cloudflare-API:er. Alla funktioner returnerar ett nytt rum och utgående meddelanden.
import { chooseAIAction } from '../game/ai';
import { applyAction, createGame } from '../game/engine';
import type { Action, GameState } from '../game/types';
import { DEFAULT_GOAL, type ClientMessage, type ErrorCode, type Goal, type ServerMessage } from './protocol';

export const MAX_SEATS = 4;
/** Fartygsfärger. Namnen finns som color.0 till color.3 i ordlistorna. */
export const SHIP_COLORS = ['#ff5d5d', '#ffb02e', '#35d48f', '#a487ff'];
const AI_NAMES = ['Ask', 'Boman', 'Ceder', 'Dahl'];
const MAX_AI_ACTIONS = 500;

export interface Seat {
  name: string;
  color: string;
  token: string | null; // null = dator
  connected: boolean;
}

export interface Room {
  code: string;
  seats: Seat[];          // platsindex == spelarindex när spelet startat
  goal: Goal;
  scenario: number | null; // null = slumpas vid start
  game: GameState | null; // null = lobby
}

export interface Outgoing { to: 'all' | number; msg: ServerMessage }
export interface RoomResult { room: Room; out: Outgoing[] }

export const createRoom = (code: string): Room => ({ code, seats: [], goal: DEFAULT_GOAL, scenario: null, game: null });

export const seatOf = (room: Room, token: string) => room.seats.findIndex(s => s.token === token);

/** Värden är den första anslutna människan, så att lobbyn inte låser sig om värden försvinner. */
function hostSeat(room: Room): number {
  const connected = room.seats.findIndex(s => s.token !== null && s.connected);
  return connected >= 0 ? connected : room.seats.findIndex(s => s.token !== null);
}

const reply = (room: Room, seat: number, code: ErrorCode): RoomResult =>
  ({ room, out: [{ to: seat, msg: { type: 'error', code } }] });

function lobby(room: Room): Outgoing {
  const host = hostSeat(room);
  return {
    to: 'all',
    msg: {
      type: 'lobby',
      seats: room.seats.map((s, i) => ({
        name: s.name, color: s.color, isAI: s.token === null, connected: s.connected, isHost: i === host,
      })),
      goal: room.goal,
      scenario: room.scenario,
      started: room.game !== null,
    },
  };
}

const welcome = (room: Room, seat: number): Outgoing =>
  ({ to: seat, msg: { type: 'welcome', you: seat, token: room.seats[seat].token!, code: room.code } });

const withLobby = (room: Room): RoomResult => ({ room, out: [lobby(room)] });

const setConnected = (room: Room, seat: number, connected: boolean): Room =>
  ({ ...room, seats: room.seats.map((s, i) => (i === seat ? { ...s, connected } : s)) });

function addSeat(room: Room, seat: Omit<Seat, 'color'>): Room {
  const color = SHIP_COLORS.find(c => !room.seats.some(s => s.color === c))!;
  return { ...room, seats: [...room.seats, { ...seat, color }] };
}

/** Tar bort en plats i lobbyn. Människor längre bak flyttas fram och får sitt nya index. */
function removeSeat(room: Room, seat: number): RoomResult {
  const next = { ...room, seats: room.seats.filter((_, i) => i !== seat) };
  const moved = next.seats.flatMap((s, i) => (i >= seat && s.token !== null ? [welcome(next, i)] : []));
  return { room: next, out: [...moved, lobby(next)] };
}

/** Ansluter en spelare. `newToken` används bara om en ny plats delas ut. */
export function join(
  room: Room, name: string, token: string | undefined, newToken: string,
): (RoomResult & { token: string }) | { error: ErrorCode } {
  const existing = token === undefined ? -1 : seatOf(room, token);
  if (existing >= 0) {
    const next = setConnected(room, existing, true);
    const out = [welcome(next, existing), lobby(next)];
    if (next.game) out.push({ to: existing, msg: { type: 'sync', state: shown(next.game) } });
    return { room: next, out, token: token! };
  }
  if (room.game) return { error: 'alreadyStarted' };
  if (room.seats.length >= MAX_SEATS) return { error: 'roomFull' };
  const next = addSeat(room, { name, token: newToken, connected: true });
  return { room: next, out: [welcome(next, next.seats.length - 1), lobby(next)], token: newToken };
}

export function disconnect(room: Room, seat: number): RoomResult {
  return withLobby(setConnected(room, seat, false));
}

/** Det klienterna får se: tärningens slumptillstånd stannar på servern, annars kan kommande slag räknas ut. */
const shown = (state: GameState): GameState => ({ ...state, rng: 0 });

/** Utför en action och lägger resultatet i `out`. Kastar om draget är otillåtet. */
function play(game: GameState, action: Action, out: Outgoing[]): GameState {
  const { state, events } = applyAction(game, action);
  out.push({ to: 'all', msg: { type: 'result', state: shown(state), events } });
  return state;
}

/** Låter datorn spela datorplatsernas turer, och med `skipTurn` även den pågående turen. */
function autoplay(game: GameState, out: Outgoing[], skipTurn = false): GameState {
  const { current, round } = game;
  for (let i = 0; i < MAX_AI_ACTIONS && game.phase !== 'over'; i++) {
    const skipping = skipTurn && game.current === current && game.round === round;
    if (!skipping && !game.players[game.current].isAI) break;
    game = play(game, chooseAIAction(game), out);
  }
  return game;
}

/**
 * Hanterar ett meddelande från en spelare som redan har en plats. `randomSeed` används om värden inte valt scenario.
 * `entropy` är ett färskt hemligt slumptal per meddelande: tärningen sås om med det inför varje drag, så att den
 * varken följer av det öppna scenarionumret eller kan räknas ut ur tidigare slag.
 */
export function handle(room: Room, seat: number, msg: Exclude<ClientMessage, { type: 'join' }>, randomSeed: number, entropy: number = randomSeed): RoomResult {
  const { game } = room;
  switch (msg.type) {
    case 'leave':
      return game ? disconnect(room, seat) : removeSeat(room, seat);

    case 'action': {
      if (!game) return reply(room, seat, 'notStarted');
      if (seat !== game.current) return reply(room, seat, 'notYourTurn');
      const out: Outgoing[] = [];
      let next: GameState;
      try {
        next = play({ ...game, rng: entropy }, msg.action, out);
      } catch {
        return reply(room, seat, 'illegalAction');
      }
      return { room: { ...room, game: autoplay(next, out) }, out };
    }

    case 'skipAbsent': {
      if (!game || game.phase === 'over' || room.seats[game.current].connected) return reply(room, seat, 'nothingToSkip');
      const out: Outgoing[] = [];
      return { room: { ...room, game: autoplay({ ...game, rng: entropy }, out, true) }, out };
    }
  }

  if (seat !== hostSeat(room)) return reply(room, seat, 'notHost');

  if (game) return reply(room, seat, 'alreadyStarted');

  switch (msg.type) {
    case 'setGoal':
      return withLobby({ ...room, goal: msg.goal });
    case 'setScenario':
      return withLobby({ ...room, scenario: msg.seed });
    case 'addAI': {
      if (room.seats.length >= MAX_SEATS) return reply(room, seat, 'roomFull');
      const name = AI_NAMES.find(n => !room.seats.some(s => s.name === n))!;
      return withLobby(addSeat(room, { name, token: null, connected: true }));
    }
    case 'removeAI': {
      const last = room.seats.map(s => s.token).lastIndexOf(null);
      return last < 0 ? reply(room, seat, 'noComputer') : removeSeat(room, last);
    }
    case 'kick':
      // Datorer och värden själv räknas alltid som anslutna.
      if (room.seats[msg.seat]?.connected !== false) return reply(room, seat, 'cannotKick');
      return removeSeat(room, msg.seat);
    case 'start': {
      if (room.seats.length < 2) return reply(room, seat, 'needTwoPlayers');
      const state = { ...createGame({
        players: room.seats.map(s => ({ name: s.name, color: s.color, isAI: s.token === null })),
        goal: room.goal,
        seed: room.scenario ?? randomSeed,
      }), rng: entropy };
      const started = { ...room, game: state };
      const out: Outgoing[] = [lobby(started), { to: 'all', msg: { type: 'sync', state: shown(state) } }];
      return { room: { ...started, game: autoplay(state, out) }, out };
    }
  }
}
