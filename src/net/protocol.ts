// Delat protokoll mellan klient (src/net/client.ts) och server (worker/index.ts).
import { GOODS, UPGRADES } from '../game/data';
import type { Action, GameEvent, GameState } from '../game/types';

export const GOALS = [5000, 8000, 12000] as const;
export type Goal = (typeof GOALS)[number];
export const DEFAULT_GOAL: Goal = 8000;

export const MAX_SCENARIO = 999_999; // scenarionummer: 1..MAX_SCENARIO

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // utan 0/O/1/I/L
export const CODE_LENGTH = 5;
export const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);
export const MAX_NAME = 20;
export const MAX_MESSAGE = 4096;
/** Turnstile: åtgärdsnamnet som klienten begär och servern kräver, och längsta tillåtna bevis. */
export const TURNSTILE_ACTION = 'play';
export const MAX_TURNSTILE = 2048;
/** Platsens token skickas som underprotokoll vid anslutning, så att servern känner igen spelare med plats. */
export const SEAT_PROTOCOL = 'seat.';
/** Stängningskod: servern vill inte ha tillbaka klienten (rummet fullt, startat eller utgånget). */
export const CLOSE_REJECTED = 4000;

/** Klienten översätter koden till text; spelarna i ett rum kan ha olika språk. */
export type ErrorCode =
  | 'roomNotFound' | 'roomFull' | 'alreadyStarted' | 'alreadyJoined' | 'notJoined' | 'invalidMessage'
  | 'notHost' | 'needTwoPlayers' | 'cannotKick' | 'noComputer'
  | 'notStarted' | 'notYourTurn' | 'illegalAction' | 'nothingToSkip'
  | 'botCheck' // Turnstile-kontrollen saknas eller underkändes
  | 'offline' | 'createFailed'; // uppstår i klienten

export type ClientMessage =
  | { type: 'join'; name: string; token?: string; turnstile?: string } // turnstile krävs för en ny plats
  | { type: 'setGoal'; goal: Goal }        // värd, i lobbyn
  | { type: 'setScenario'; seed: number | null } // värd, i lobbyn; null = slumpas vid start
  | { type: 'addAI' }                      // värd, i lobbyn
  | { type: 'removeAI' }                   // värd, i lobbyn: tar bort den senast tillagda
  | { type: 'kick'; seat: number }         // värd, i lobbyn: tar bort en frånkopplad spelare
  | { type: 'start' }                      // värd, i lobbyn
  | { type: 'skipAbsent' }                 // alla: datorn spelar en frånkopplad spelares tur
  | { type: 'action'; action: Action }     // spelaren vars tur det är
  | { type: 'leave' };

export interface LobbySeat { name: string; color: string; isAI: boolean; connected: boolean; isHost: boolean }

export type ServerMessage =
  | { type: 'welcome'; you: number; token: string; code: string } // skickas igen om platsen ändras i lobbyn
  | { type: 'lobby'; seats: LobbySeat[]; goal: Goal; scenario: number | null; started: boolean }
  | { type: 'result'; state: GameState; events: GameEvent[] }     // ett per utförd action, även datorns
  | { type: 'sync'; state: GameState }                            // vid start och återanslutning
  | { type: 'error'; code: ErrorCode };

function parseAction(a: any): Action | null {
  switch (a?.type) {
    case 'roll':
    case 'stay':
    case 'endTurn':
      return { type: a.type };
    case 'move':
      return typeof a.to === 'string' ? { type: 'move', to: a.to } : null;
    case 'buy':
    case 'sell':
      return GOODS.some(g => g.id === a.good) && Number.isInteger(a.qty) ? { type: a.type, good: a.good, qty: a.qty } : null;
    case 'upgrade':
      return Object.keys(UPGRADES).includes(a.kind) ? { type: 'upgrade', kind: a.kind } : null;
    default:
      return null;
  }
}

/** Validerar ett otillförlitligt klientmeddelande; null om det är ogiltigt. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return null;
  let m: any;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  switch (m?.type) {
    case 'join': {
      if (typeof m.name !== 'string') return null;
      const name = [...m.name.trim()].slice(0, MAX_NAME).join('').trim();
      if (!name) return null;
      const join: Extract<ClientMessage, { type: 'join' }> = { type: 'join', name };
      if (typeof m.token === 'string') join.token = m.token;
      if (typeof m.turnstile === 'string' && m.turnstile.length <= MAX_TURNSTILE) join.turnstile = m.turnstile;
      return join;
    }
    case 'setGoal':
      return GOALS.includes(m.goal) ? { type: 'setGoal', goal: m.goal } : null;
    case 'setScenario':
      return m.seed === null || (Number.isInteger(m.seed) && m.seed >= 1 && m.seed <= MAX_SCENARIO)
        ? { type: 'setScenario', seed: m.seed } : null;
    case 'kick':
      return Number.isInteger(m.seat) ? { type: 'kick', seat: m.seat } : null;
    case 'action': {
      const action = parseAction(m.action);
      return action && { type: 'action', action };
    }
    case 'addAI':
    case 'removeAI':
    case 'start':
    case 'skipAbsent':
    case 'leave':
      return { type: m.type };
    default:
      return null;
  }
}
