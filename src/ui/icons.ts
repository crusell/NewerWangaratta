import type { GoodId, WorldEvent } from '../game/types';
import { goodName } from '../i18n/format';

export const GOOD_COLOR: Record<GoodId, string> = {
  spannmal: '#d9a52b', malm: '#b4543a', olja: '#566879', stal: '#b9cad6', kaffe: '#8d5f3c', bilar: '#3b7de0', elektronik: '#1fa89c',
};

const lin = (id: string, stops: [number, string][], x2 = 0, y2 = 1) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops
    .map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const floor = (rx = 24, cy = 57) => `<ellipse cx="32" cy="${cy}" rx="${rx}" ry="4" fill="#000" opacity=".3"/>`;

const kernel = (x: number, y: number, r: number) =>
  `<path transform="translate(${x} ${y}) rotate(${r})" d="M0-4c3 2 3 6 0 8-3-2-3-6 0-8z" fill="#ffe08a" stroke="#8a5a10" stroke-width=".7"/>`;
const wheat = (rot: number, len: number) => `<g transform="translate(32 40) rotate(${rot})"><path d="M0 0V${-len}" stroke="#c98f22" stroke-width="2"/>${[0, 1, 2, 3]
  .map(i => `<path d="M0 ${-len + 2 + i * 6}c-6-1-8-6-7-9 5 1 7 5 7 9zM0 ${-len + 2 + i * 6}c6-1 8-6 7-9-5 1-7 5-7 9z" fill="url(#gi-corn)" stroke="#7d5210" stroke-width=".8"/>`).join('')}<path d="M0 ${-len}c-4-4-3-9 0-12 3 3 4 8 0 12z" fill="url(#gi-corn)" stroke="#7d5210" stroke-width=".8"/></g>`;
const spannmal = `${floor(27)}${wheat(-30, 20)}${wheat(30, 20)}${wheat(0, 23)}
  <path d="M4 56C12 50 20 36 32 35s20 15 28 21c-14 4-42 4-56 0z" fill="url(#gi-corn)" stroke="#7d5210" stroke-width="1.4"/>
  ${[[14, 52, 60], [21, 47, 20], [28, 41, 70], [35, 40, 10], [30, 51, 100], [40, 46, 40], [44, 53, 80], [51, 53, 20], [22, 54, 120], [36, 54, 30]].map(([x, y, r]) => kernel(x, y, r)).join('')}`;

const rock = (d: string, hi: string) => `<path d="${d}" fill="url(#gi-ore)" stroke="#2c1009" stroke-width="1.4" stroke-linejoin="round"/><path d="${hi}" fill="#f0a184" opacity=".75"/>`;
const malm = `${floor(28)}
  ${rock('M18 38 22 20l12-9 13 7 4 17-10 9-16 1z', 'M22 20l12-9 3 8-9 8z')}<path d="M37 19l10-1 4 17-10 9-4-14z" fill="#4e1c11" opacity=".55"/>
  ${rock('M4 55 6 42l9-7 12 5 4 11-6 6-15 1z', 'M6 42l9-7 3 7-7 6z')}<path d="M18 42l9-2 4 11-6 6-5-6z" fill="#4e1c11" opacity=".5"/>
  ${rock('M30 56 33 44l11-8 12 4 5 12-7 6-17 1z', 'M33 44l11-8 3 7-8 7z')}<path d="M47 43l9-3 5 12-7 6-6-6z" fill="#4e1c11" opacity=".5"/>
  <path d="M30 27l3-3 2 4-3 2zM13 47l3-1 1 3-3 1zM42 49l3-2 2 3-3 2z" fill="#ffd9a8"/>`;

const olja = `${floor(20)}
  <path d="M13 12v41c0 7 32 7 32 0V12z" fill="url(#gi-drum)" stroke="#0b1218" stroke-width="1.5"/>
  <path d="M13 24c0 6 32 6 32 0v5c0 6-32 6-32 0zM13 40c0 6 32 6 32 0v5c0 6-32 6-32 0z" fill="#0e161d" opacity=".55"/>
  <path d="M13 24c0 6 32 6 32 0M13 40c0 6 32 6 32 0" fill="none" stroke="#c4d4e0" stroke-width="1" opacity=".7"/>
  <ellipse cx="29" cy="12" rx="16" ry="5" fill="#9fb2c2" stroke="#0b1218" stroke-width="1.4"/><ellipse cx="29" cy="12" rx="12" ry="3.4" fill="#5d7081"/><ellipse cx="35" cy="12" rx="2.6" ry="1.2" fill="#0b1218"/>
  <path d="M17 17v36" stroke="#fff" stroke-width="2.4" opacity=".4" stroke-linecap="round"/>
  <path d="M48 28c7 9 11 14 11 20a11 11 0 0 1-22 0c0-6 4-11 11-20z" fill="url(#gi-oil)" stroke="#7a4300" stroke-width="1.4"/><path d="M42 48c0 4 2 6 5 7" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".75"/>`;

const stal = `${floor(28)}
  <path d="M4 44 40 26l20 7v5L24 57 4 49z" fill="#5f7485" stroke="#0b1620" stroke-width="1.4" stroke-linejoin="round"/><path d="M4 44 40 26l20 7-36 18z" fill="#c3d3de" stroke="#0b1620" stroke-width="1.2" stroke-linejoin="round"/><path d="M13 44 43 29M20 47l30-15" stroke="#7f95a5" stroke-width="1.6"/>
  <ellipse cx="38" cy="25" rx="13" ry="17" fill="#6d8495" stroke="#0b1620" stroke-width="1.5"/><path d="M26 8h12v34H26z" fill="url(#gi-steel)"/><path d="M26 8h12M26 42h12" stroke="#0b1620" stroke-width="1.5"/>
  <ellipse cx="26" cy="25" rx="13" ry="17" fill="#dfeaf1" stroke="#0b1620" stroke-width="1.5"/><g fill="none" stroke="#7d94a4" stroke-width="1.3"><ellipse cx="26" cy="25" rx="10.6" ry="14"/><ellipse cx="26" cy="25" rx="8.4" ry="11"/></g>
  <ellipse cx="26" cy="25" rx="5.6" ry="7.6" fill="#101d27" stroke="#0b1620" stroke-width="1.2"/><path d="M33 8.5v33" stroke="#ff8a4c" stroke-width="2.4"/><path d="M17 17c2-4 5-6 8-6" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>`;

const bean = (x: number, y: number, r: number, s = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><ellipse rx="7" ry="5" fill="url(#gi-bean)" stroke="#2b1408" stroke-width="1.2"/><path d="M-6 0c4-3 8 3 12 0" fill="none" stroke="#2b1408" stroke-width="1.5"/></g>`;
const kaffe = `${floor(25)}
  <path d="M14 22C8 34 7 52 13 57h36c7-5 6-23 0-35z" fill="url(#gi-jute)" stroke="#3a240f" stroke-width="1.5"/>
  <path d="M11 32c12 3 30 3 41 0M9 43c14 3 32 3 45 0M20 24c-4 12-4 24-1 33M43 24c4 12 4 24 2 33" stroke="#6f4f26" fill="none" stroke-width=".9" opacity=".6"/>
  <ellipse cx="31.5" cy="21" rx="18" ry="7" fill="#2f170a" stroke="#3a240f" stroke-width="1.5"/>${bean(22, 18, 20)}${bean(33, 15, -25)}${bean(42, 19, 35)}${bean(29, 22, 5)}${bean(38, 23, -10)}
  <path d="M12 21c3 8 36 8 39 0 3 2 2 8-1 9-10 4-27 4-37 0-3-1-4-7-1-9z" fill="#e2c48b" stroke="#3a240f" stroke-width="1.3"/>
  <circle cx="31.5" cy="44" r="8.5" fill="#f2dfb4" opacity=".9"/>${bean(31.5, 44, -40, 0.9)}${bean(56, 55, 15, 0.8)}`;

const bilar = `${floor(29, 52)}
  <path d="M4 42c0-7 3-9 9-10l6-10c2-3 4-4 8-4h12c4 0 6 1 9 4l7 9c5 1 7 4 7 9v5c0 2-1 3-3 3H7c-2 0-3-1-3-3z" fill="url(#gi-car)" stroke="#071c3c" stroke-width="1.5" stroke-linejoin="round"/>
  <path d="M18 32l5-8c1-2 3-2.5 5-2.5h3V32zM34 21.5h4c3 0 5 1 7 3l5 7.5H34z" fill="#0c2338" stroke="#071c3c"/><path d="M20 31l5-8h3l-5 8zM37 31l3-9h2l-2 9z" fill="#8fd4ff" opacity=".7"/>
  <path d="M8 36h48" stroke="#fff" stroke-width="1.3" opacity=".45"/><path d="M32 33v13M14 35c3-1 40-1 44 0" stroke="#071c3c" stroke-width=".9" opacity=".6" fill="none"/><path d="M35 37h4" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M57 36l5 1.5v3l-5-.5z" fill="#fff3b8"/><path d="M4 38h4v4H4z" fill="#ff5a4f"/>
  ${[17, 49].map(x => `<circle cx="${x}" cy="46" r="8" fill="#0b1118"/><circle cx="${x}" cy="46" r="4.8" fill="#c9d6df"/><path d="M${x} 41v10M${x - 5} 46h10M${x - 3.5} 42.5l7 7M${x + 3.5} 42.5l-7 7" stroke="#5d6d79" stroke-width="1.2"/><circle cx="${x}" cy="46" r="1.5" fill="#0b1118"/>`).join('')}`;

const legs = [18, 25, 32, 39, 46];
const elektronik = `${floor(24, 58)}
  <g stroke="#e4c063" stroke-width="2.6" stroke-linecap="round">${legs.map(p => `<path d="M${p} 5v9M${p} 50v9M5 ${p}h9M50 ${p}h9"/>`).join('')}</g>
  <rect x="11" y="11" width="42" height="42" rx="5" fill="url(#gi-chip)" stroke="#021a1a" stroke-width="1.5"/>
  <path d="M16 21h7l4 4M48 21h-7l-4 4M16 43h7l4-4M48 43h-7l-4-4M32 15v8M32 41v8" stroke="#57f0df" stroke-width="1.3" fill="none" opacity=".8"/>
  <g fill="#57f0df"><circle cx="16" cy="21" r="1.6"/><circle cx="48" cy="21" r="1.6"/><circle cx="16" cy="43" r="1.6"/><circle cx="48" cy="43" r="1.6"/></g>
  <rect x="22" y="22" width="20" height="20" rx="3" fill="#071d22" stroke="#57f0df" stroke-width="1.4"/><path d="M25 36l5-9h3l-2 5h5l-6 8 1-4z" fill="#ffc65a"/><path d="M14 14h22L14 36z" fill="#fff" opacity=".1"/>`;

const lastrum = `${floor(29)}
  <path d="M3 42h58l-6 13H10z" fill="#dc4b45" stroke="#0b1218" stroke-width="1.4" stroke-linejoin="round"/><path d="M8 50h49l-2 5H10z" fill="#6b1f22"/>
  ${([[14, 34, '#3b7de0'], [27, 34, '#d9a52b'], [40, 34, '#1fa89c'], [14, 26, '#d9a52b'], [27, 26, '#1fa89c'], [40, 26, '#b4543a'], [27, 18, '#3b7de0']] as [number, number, string][])
    .map(([x, y, c]) => `<rect x="${x}" y="${y}" width="12.5" height="7.5" fill="${c}" stroke="#0b1218"/><path d="M${x + 3} ${y + 1.5}v5M${x + 6} ${y + 1.5}v5M${x + 9} ${y + 1.5}v5" stroke="#000" opacity=".3"/>`).join('')}
  <path d="M5 23h7v19H5z" fill="#eef5f8" stroke="#0b1218"/><path d="M6 26h5M6 30h5" stroke="#1d4d66" stroke-width="2"/>
  <path d="M54 5v14M47 12h14" stroke="#5fe3e8" stroke-width="4" stroke-linecap="round"/>`;
const motor = `${floor(22)}
  <g transform="translate(32 33)">${[0, 72, 144, 216, 288].map(a => `<path transform="rotate(${a})" d="M-3-5c-11-6-11-21 0-25 9 4 12 15 6 25z" fill="url(#gi-brass)" stroke="#4a2c05" stroke-width="1.4"/><path transform="rotate(${a})" d="M-4-10c-5-5-5-12 0-16" stroke="#fff" stroke-width="1.6" fill="none" opacity=".5"/>`).join('')}
  <circle r="8" fill="#e7eef2" stroke="#24333d" stroke-width="1.6"/><circle r="3.5" fill="#7d929f" stroke="#24333d"/></g>`;
const vakter = `${floor(18)}
  <path d="M32 4c7 5 15 7 23 7 0 22-6 38-23 47C15 49 9 33 9 11c8 0 16-2 23-7z" fill="url(#gi-shield)" stroke="#041824" stroke-width="1.6"/><path d="M32 4c7 5 15 7 23 7 0 22-6 38-23 47z" fill="#000" opacity=".22"/>
  <path d="M32 10c6 4 11 5 17 5.5C48 32 44 44 32 51.5 20 44 16 32 15 15.5 21 15 26 14 32 10z" fill="none" stroke="#8ff0f3" stroke-width="1.5"/>
  <circle cx="32" cy="29" r="9" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M32 16v8M32 34v8M19 29h8M37 29h8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><circle cx="32" cy="29" r="2" fill="#ff5a4f"/>`;

const barred = `<circle cx="32" cy="32" r="25" fill="#2a0b0d" fill-opacity=".7" stroke="#ff4b45" stroke-width="7"/><path d="M15 15l34 34" stroke="#ff4b45" stroke-width="7"/>`;
const contract = `<path d="M13 5h28l10 10v44H13z" fill="#e9f3f7" stroke="#0b1a24" stroke-width="1.6" stroke-linejoin="round"/><path d="M41 5v10h10z" fill="#a9c0cc" stroke="#0b1a24"/><path d="M19 22h26M19 29h26M19 36h15" stroke="#5b7886" stroke-width="2.4" stroke-linecap="round"/><circle cx="42" cy="46" r="11" fill="#ffb547" stroke="#5a3600" stroke-width="1.5"/><path d="M37 46l4 4 7-8" fill="none" stroke="#3d2400" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
const risk = `<path d="M32 6 60 55H4z" fill="url(#gi-warn)" stroke="#3a0f0a" stroke-width="2" stroke-linejoin="round"/><path d="M32 13 53 51H11z" fill="none" stroke="#fff" stroke-width="1.4" opacity=".5"/><path d="M29 24h6l-1.5 16h-3z" fill="#fff"/><circle cx="32" cy="46" r="3" fill="#fff"/>`;
const economy = `<rect x="5" y="8" width="54" height="46" rx="5" fill="#0d2736" stroke="#3d7288" stroke-width="2"/><path d="M12 44V34h8v10zM24 44V28h8v16zM36 44V32h8v12z" fill="#2c6a80"/><path d="M12 32l11-9 10 7 18-15" fill="none" stroke="#ffb547" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M42 13h11v11" fill="none" stroke="#ffb547" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
const shipyard = `${floor(28)}<path d="M10 56V14M22 56V14M8 14h52M10 26l12-12M10 40l12-14M10 54l12-14M16 14V6l38 8" stroke="#ffb547" stroke-width="3.4" fill="none" stroke-linejoin="round"/><path d="M48 14v14" stroke="#dbe8ee" stroke-width="2"/><path d="M26 44h34l-5 11H30z" fill="#dc4b45" stroke="#0b1218" stroke-width="1.4"/><path d="M40 28h16v9H40z" fill="#3b7de0" stroke="#0b1218" stroke-width="1.4"/><path d="M30 38h7v6h-7z" fill="#eef5f8" stroke="#0b1218"/>`;
const finance = `${floor(27)}${[[20, 50], [20, 44], [20, 38], [44, 50], [44, 44], [44, 38], [44, 32], [44, 26]].map(([x, y]) => `<path d="M${x - 14} ${y}v5c0 6 28 6 28 0v-5z" fill="#a86a12" stroke="#3d2400"/><ellipse cx="${x}" cy="${y}" rx="14" ry="5" fill="url(#gi-brass)" stroke="#3d2400"/>`).join('')}<path d="M14 8v17M8 15l6-7 6 7" stroke="#45e0a0" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

const SYMBOLS = { spannmal, malm, olja, stal, kaffe, bilar, elektronik, lastrum, motor, vakter, barred, contract, risk, economy, shipyard, finance };
export type IconId = keyof typeof SYMBOLS;

/** Alla ikoner som <symbol> i en gemensam, osynlig SVG. */
export function iconDefs(): string {
  return `<svg class="icon-defs" width="0" height="0" aria-hidden="true"><defs>
    ${lin('gi-corn', [[0, '#ffe594'], [1, '#d3952a']])}${lin('gi-ore', [[0, '#d5704f'], [1, '#7c3120']], 1)}
    ${lin('gi-drum', [[0, '#3d4f5e'], [0.35, '#8296a6'], [1, '#26343f']], 1, 0)}${lin('gi-steel', [[0, '#f2f8fb'], [0.35, '#9fb4c2'], [1, '#4d6272']])}${lin('gi-oil', [[0, '#ffce5c'], [1, '#e07b10']])}
    ${lin('gi-bean', [[0, '#a5683a'], [1, '#5a2f14']])}${lin('gi-jute', [[0, '#dcbb80'], [1, '#9c743d']], 1)}
    ${lin('gi-car', [[0, '#7db4ff'], [0.5, '#3b7de0'], [1, '#1b4590']])}${lin('gi-chip', [[0, '#1f8d86'], [1, '#0a3f45']], 1)}
    ${lin('gi-brass', [[0, '#ffe2a0'], [1, '#b9761d']], 1)}${lin('gi-shield', [[0, '#2fa7b8'], [1, '#0d4a63']], 1)}${lin('gi-warn', [[0, '#ff8a5c'], [1, '#d22f35']])}
    ${Object.entries(SYMBOLS).map(([id, body]) => `<symbol id="i-${id}" viewBox="0 0 64 64">${body}</symbol>`).join('')}
  </defs></svg>`;
}

export const icon = (id: IconId) => `<svg class="icon" viewBox="0 0 64 64" aria-hidden="true"><use href="#i-${id}"/></svg>`;
export const goodIcon = (id: GoodId) =>
  `<svg class="icon" viewBox="0 0 64 64" role="img" aria-label="${goodName(id)}"><title>${goodName(id)}</title><use href="#i-${id}"/></svg>`;
/** För kartans SVG, centrerad på (x, y). */
export const iconAt = (id: IconId, x: number, y: number, size: number) =>
  `<use href="#i-${id}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}"/>`;

/** Lastplats som korrugerad container i varans färg. */
export const slot = (good: GoodId | undefined) =>
  good ? `<span class="slot" style="--c:${GOOD_COLOR[good]}">${goodIcon(good)}</span>` : '<span class="slot empty"></span>';

/** Ikon efter vad världshändelsen påverkar. */
export function worldEventIcon(e: WorldEvent): IconId {
  if (e.closed) return 'barred';
  if (e.goodFactor) return Object.keys(e.goodFactor)[0] as GoodId;
  if (e.cardWeight) return 'risk';
  if (e.demandFactor) return 'economy';
  return e.upgradeFactor ? 'shipyard' : 'finance';
}
