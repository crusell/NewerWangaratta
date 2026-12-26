import type { GoodId } from '../game/types';
import { GOOD_COLOR } from './icons';

const INK = '#07121b';

export interface ShipSpec { color: string; holdSize: number; cargo: GoodId[] }

const shipLength = (hold: number) => 34 + hold * 14;

const bay = (x: number, good: GoodId | undefined) => {
  if (!good) return `<path d="M${x} -14.5h12v-3H${x}z" fill="#44596a" stroke="${INK}" stroke-width=".6"/><path d="M${x + 4} -17v2.5M${x + 8} -17v2.5" stroke="${INK}" stroke-width=".6"/>`;
  return [0, 1, 2].map(k => {
    const y = -21 - k * 6.4;
    return `<rect x="${x}" y="${y}" width="12" height="6.2" fill="${GOOD_COLOR[good]}" stroke="${INK}" stroke-width=".7"/><path d="M${x + 2.4} ${y + 1}v4.2m2.4-4.2v4.2m2.4-4.2v4.2m2.4-4.2v4.2" stroke="#000" stroke-width=".7" opacity=".32"/><path d="M${x + 0.5} ${y + 0.8}h11" stroke="#fff" stroke-width=".7" opacity=".5"/>`;
  }).join('');
};

/** Containerfartyg från sidan, fören åt höger. Origo i vattenlinjen; varje lastplats är en containerrad. */
export function shipArt({ color, holdSize, cargo }: ShipSpec): string {
  const L = shipLength(holdSize), l = -L / 2, r = L / 2;
  return `
    <path d="M${l - 4} 4Q0 9 ${r + 6} 4 0-2 ${l - 4} 4z" fill="#000" opacity=".4"/>
    ${Array.from({ length: holdSize }, (_, i) => bay(+(l + 20 + i * 13.2).toFixed(1), cargo[i])).join('')}
    <g transform="translate(${l} 0)">
      <path d="M1.5-15v-15h6v15z" fill="${color}" stroke="${INK}" stroke-width=".9"/><path d="M1.5-26h6v3h-6z" fill="#fff"/><path d="M1.5-31.5h6v2h-6z" fill="${INK}"/>
      <path d="M8-14v-24h9.5v24z" fill="#f2f7f9" stroke="${INK}" stroke-width=".9"/><path d="M5.5-38h14v-5.5h-14z" fill="#fff" stroke="${INK}" stroke-width=".9"/>
      <path d="M7-41.8h11.5v2.2H7z" fill="#0f5570"/><path d="M9.5-34h6.5M9.5-30h6.5M9.5-26h6.5M9.5-22h6.5" stroke="#3c7d97" stroke-width="1.4" stroke-dasharray="1.5 1"/>
      <path d="M12.5-43.5v-8M9-49h7" stroke="#dfeaf0" stroke-width="1.1"/><circle cx="12.5" cy="-52" r="1.5" fill="#ff5a4f"/>
    </g>
    <path d="M${l} -15H${r - 7}L${r + 5} -18.5 ${r - 2} -3C${r + 1} 0 ${r} 4 ${r - 5} 4H${l + 5}Q${l} 1 ${l} -15z" fill="${color}" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M${l + 0.7} -4H${r - 1.8}C${r + 0.4} 0 ${r - 0.5} 3.5 ${r - 5} 3.5H${l + 5}Q${l + 1.5} 1 ${l + 0.7} -4z" fill="#7d2529"/>
    <path d="M${l + 0.5} -4.3H${r - 2}" stroke="#fff"/><path d="M${l + 1} -13.6H${r - 7}l9-2.5" stroke="#fff" opacity=".55" fill="none"/>
    <path d="M${l} -9H${r}L${r - 2} -4.5H${l + 0.6}z" fill="#000" opacity=".16"/>
    <path d="M${l - 2} 5c6-3 9 2 15-1s9 2 15 0 9 2 15-1 9 2 15 0 9 2 15-1${holdSize > 3 ? 's9 2 15 0' : ''}" fill="none" stroke="#c9f4ff" stroke-width="1.7" stroke-linecap="round" opacity=".75"/>`;
}

export const shipIcon = (spec: ShipSpec) => {
  const w = shipLength(5) + 14;
  return `<svg class="ship-icon" viewBox="${-w / 2} -56 ${w} 66" aria-hidden="true">${shipArt(spec)}</svg>`;
};

const PREVIEW_CARGO: GoodId[] = ['bilar', 'spannmal', 'elektronik', 'malm', 'kaffe'];
/** Fullastat fartyg som visar rederiets färg. */
export const previewShip = (color: string, holdSize = 3) => shipIcon({ color, holdSize, cargo: PREVIEW_CARGO.slice(0, holdSize) });
