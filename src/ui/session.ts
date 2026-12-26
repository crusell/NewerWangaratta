import type { Action, GameEvent, GameState } from '../game/types';
import { applyAction } from '../game/engine';
import { chooseAIAction } from '../game/ai';
import type { ConnectionStatus } from '../net/client';
import type { LobbySeat } from '../net/protocol';
import { sleep } from './util';

export interface Result { state: GameState; events: GameEvent[] }

/** Källan till drag och resultat. UI:t vet inte om spelet körs lokalt eller över nätet. */
export interface Session {
  /** Spelar-id som styrs från den här skärmen. */
  localSeats: number[] | 'all';
  send(action: Action): void;
  /** Anropas för varje resultat i ordning. Om cb returnerar ett löfte får sessionen vänta in animationerna. */
  onResult(cb: (r: Result) => void | Promise<void>): void;
  /** Slutar leverera resultat. */
  close(): void;
  /** Finns bara i onlinespel. */
  readonly online?: Online;
}

/** Vad spelskärmen gör när något annat än ett resultat kommer från servern. */
export interface OnlineView {
  /** Ersätter läget utan animation, efter återanslutning. */
  sync(state: GameState): void;
  /** Servern avvisade något: visa texten och lås upp. */
  error(message: string): void;
  /** Platser eller anslutning har ändrats. */
  refresh(): void;
}

export interface Online {
  readonly code: string;
  readonly seats: LobbySeat[];      // samma ordning som spelarna
  readonly status: ConnectionStatus;
  skipAbsent(): void;
  attach(view: OnlineView): void;
}

const AI_PAUSE = 500;

export class LocalSession implements Session {
  readonly localSeats: number[];
  private cb: (r: Result) => void | Promise<void> = () => {};
  private open = true;

  /** persist anropas en gång per resultat, före animationerna. */
  constructor(private state: GameState, private persist: (r: Result) => void) {
    this.localSeats = state.players.filter(p => !p.isAI).map(p => p.id);
  }

  onResult(cb: (r: Result) => void | Promise<void>) { this.cb = cb; }
  close() { this.open = false; }

  /** Låter datorn spela om det är dess tur. Anropas en gång när spelet öppnas. */
  start() { void this.runAI(); }

  send(action: Action) { void this.apply(action).then(() => this.runAI()); }

  private async apply(action: Action) {
    const result = applyAction(this.state, action);
    this.state = result.state;
    this.persist(result);
    await this.cb(result);
  }

  private async runAI() {
    while (this.open && this.state.phase !== 'over' && this.state.players[this.state.current].isAI) {
      await sleep(AI_PAUSE);
      if (this.open) await this.apply(chooseAIAction(this.state));
    }
  }
}
