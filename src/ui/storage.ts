import type { GameState } from '../game/types';
import { GOODS, PORTS } from '../game/data';
import { tokenKey } from '../net/client';
import type { LogEntry } from './log';

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null; // blockerad lagring eller trasig data
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* lagring full eller blockerad: spelet går bra ändå */ }
}

/** Ett lokalt spel. Sparas efter varje drag. */
export interface Save { id: number; savedAt: number; state: GameState; log: LogEntry[] }

export const MAX_SAVES = 3;
const SAVES_KEY = 'sju-hav:saves';

/** Spel från en version med andra hamnar eller varor går inte att öppna. */
export const playable = ({ scenario }: GameState) =>
  PORTS.every(p => scenario.markets[p.id]) && GOODS.every(g => scenario.basePrices[g.id]);

/** Sparade spel, senast spelade först. */
export const loadSaves = () => (read<Save[]>(SAVES_KEY) ?? []).filter(s => playable(s.state));
export const deleteSave = (id: number) => write(SAVES_KEY, loadSaves().filter(s => s.id !== id));
/** Lägger spelet först. Blir de för många försvinner det äldsta. */
export const putSave = (save: Save) => write(SAVES_KEY, [save, ...loadSaves().filter(s => s.id !== save.id)].slice(0, MAX_SAVES));

/** Ett onlinerum som den här webbläsaren har en plats i. round är null tills spelet startat; log är den här webbläsarens loggbok. */
export interface RoomEntry { code: string; name: string; round: number | null; openedAt: number; log?: LogEntry[] }

const ROOMS_KEY = 'sju-hav:rooms';

export const loadRooms = () => read<RoomEntry[]>(ROOMS_KEY) ?? [];
export const findRoom = (code: string) => loadRooms().find(r => r.code === code);
export const putRoom = (room: RoomEntry) => write(ROOMS_KEY, [room, ...loadRooms().filter(r => r.code !== room.code)]);
/** Glömmer rummet och platsen i det. */
export function forgetRoom(code: string) {
  write(ROOMS_KEY, loadRooms().filter(r => r.code !== code));
  try { localStorage.removeItem(tokenKey(code)); } catch { /* blockerad lagring */ }
}

const NAME_KEY = 'sju-hav:name';
export const loadName = () => read<string>(NAME_KEY) ?? '';
export const saveName = (name: string) => write(NAME_KEY, name);
