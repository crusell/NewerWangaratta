import type { Action, GameEvent, GameState } from '../game/types';
import type { ConnectionStatus, RoomConnection } from '../net/client';
import type { LobbySeat } from '../net/protocol';
import type { Online, OnlineView, Result, Session } from './session';

/** Ett onlinespel. Servern räknar; den här klassen skickar drag och lämnar resultaten vidare till spelskärmen. */
export class NetSession implements Session, Online {
  readonly online = this;
  seats: LobbySeat[] = [];
  status: ConnectionStatus = 'connecting';
  /** Spelaren har lämnat eller pausat, eller servern har stängt. Då ska inget mer visas. */
  left = false;
  private view: OnlineView | null = null;
  private cb: (r: Result) => void = () => {};

  constructor(readonly code: string, private conn: () => RoomConnection) {}

  /** Platsen kan ändras i lobbyn, så läs den alltid på nytt. */
  get localSeats() { return [this.conn().you]; }
  send(action: Action) { this.conn().action(action); }
  skipAbsent() { this.conn().skipAbsent(); }
  onResult(cb: (r: Result) => void) { this.cb = cb; }
  attach(view: OnlineView) { this.view = view; }
  close() {
    this.left = true;
    this.view = null;
    this.cb = () => {};
    this.conn().leave();
  }

  // Anropas av online.ts när något kommer från servern.
  get playing() { return this.view !== null; }
  result(state: GameState, events: GameEvent[]) { this.cb({ state, events }); }
  sync(state: GameState) { this.view?.sync(state); }
  error(message: string) { this.view?.error(message); }
  setSeats(seats: LobbySeat[]) { this.seats = seats; this.view?.refresh(); }
  setStatus(status: ConnectionStatus) { this.status = status; this.view?.refresh(); }
}
