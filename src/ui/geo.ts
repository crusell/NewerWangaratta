import type { NodeId, PortId, Route } from '../game/types';
import { MAP_H, MAP_W, NODES, ROUTES, bezier, isPort } from '../game/data';
import { warp, type Pt } from './world';

export const VIEWBOX = `0 0 ${MAP_W} ${MAP_H}`;
/** Kartbilden fortsätter söderut hit, för skärmar där kartytan är högre än 8:5. */
export const DRAWN_H = 1250;

/** Var rutorna ritas. Använd alltid POS, aldrig NODES[..].x och .y. */
export const POS = Object.fromEntries(Object.values(NODES).map(n => [n.id, warp([n.x, n.y])])) as Record<NodeId, Pt>;

/** Punkt på farleden. För rutter över Stilla havet kan x bli negativt, se wrapX. */
export function routePoint(r: Route, t: number): Pt {
  const a = NODES[r.a], b = NODES[r.b];
  return warp(bezier([a.x, a.y], r.ctrl, [b.x - (r.wrap ? MAP_W : 0), b.y], t));
}
export const wrapX = (x: number) => ((x % MAP_W) + MAP_W) % MAP_W;

/** SVG-bana för hela farleden; vid kartkanten ritas den två gånger. */
export function routeD(r: Route): string {
  const pts = Array.from({ length: 49 }, (_, i) => routePoint(r, i / 48));
  const one = (dx: number) => `M${pts.map(([x, y]) => `${(x + dx).toFixed(1)} ${y.toFixed(1)}`).join('L')}`;
  return r.wrap ? one(0) + one(MAP_W) : one(0);
}

const SEGMENTS = new Map<string, { route: Route; t0: number; t1: number }>();
for (const route of ROUTES) {
  const chain = [route.a, ...route.nodes, route.b];
  const n = chain.length - 1;
  for (let i = 0; i < n; i++) {
    SEGMENTS.set(`${chain[i]}|${chain[i + 1]}`, { route, t0: i / n, t1: (i + 1) / n });
    SEGMENTS.set(`${chain[i + 1]}|${chain[i]}`, { route, t0: (i + 1) / n, t1: i / n });
  }
}

// Namnskyltarnas övre vänstra hörn, placerade så att farlederna går fria.
export const TAG: Record<PortId, Pt> = {
  goteborg: [676, 22], lulea: [972, 8], helsingfors: [985, 102], newyork: [300, 160], houston: [300, 284], losangeles: [106, 252], santos: [436, 732], lagos: [742, 400],
  kapstaden: [856, 862], pireus: [916, 224], dubai: [1057, 318], mumbai: [1140, 404], singapore: [1096, 590], shanghai: [1182, 282], sydney: [1258, 778],
};
export const TAG_W = 142, TAG_H = 58;
export const CHIP_W = 84, CHIP_H = 26, CHIP_STEP = 29; // uppdragsbrickorna under skylten

type Box = [x0: number, y0: number, x1: number, y1: number];
const hits = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const SIGNS: Box[] = Object.values(TAG).flatMap(([x, y]): Box[] => [
  [x, y, x + TAG_W, y + TAG_H],
  [x, y + TAG_H, x + CHIP_W, y + TAG_H + CHIP_STEP],
]);
/** Ytan ett fullastat fartyg av största storlek tar. shrink < 1 tillåter viss överlappning. */
const shipBox = (x: number, y: number, scale: number, shrink = 1): Box =>
  [x - 60 * scale * shrink, y - 56 * scale * shrink, x + 60 * scale * shrink, y + 9 * scale * shrink];

/** Lediga kajplatser vid en hamn, närmast först, där inget fartyg täcker en skylt. */
function findBerths(id: PortId, scale: number, count: number): Pt[] {
  const [x, y] = POS[id];
  const spots: Pt[] = [];
  for (let dx = -160; dx <= 160; dx += 5) for (let dy = -120; dy <= 160; dy += 5) spots.push([dx, dy]);
  spots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const taken: Pt[] = [];
  for (const [dx, dy] of spots) {
    const box = shipBox(x + dx, y + dy, scale);
    if (box[0] < 0 || box[1] < 0 || box[2] > MAP_W || SIGNS.some(s => hits(box, s))) continue;
    if (taken.some(([tx, ty]) => hits(shipBox(dx, dy, scale, 0.7), shipBox(tx, ty, scale, 0.7)))) continue;
    if (taken.push([dx, dy]) === count) break;
  }
  return taken;
}
export const CROWD_SCALE = 0.8; // fartyg som delar ruta ritas mindre
const BERTHS = Object.fromEntries((Object.keys(TAG) as PortId[]).map(id =>
  [id, { alone: findBerths(id, 1, 1)[0], shared: findBerths(id, CROWD_SCALE, 4) }])) as Record<PortId, { alone: Pt; shared: Pt[] }>;

// Förskjutning när flera fartyg delar en ruta till sjöss.
const SPREAD: Pt[][] = [
  [[0, 0]],
  [[-34, -10], [32, 14]],
  [[-42, -14], [40, -4], [-8, 28]],
  [[-42, -18], [42, -10], [-38, 24], [44, 32]],
];

/** Viloplatsen för fartyg nummer i av count vid en nod. */
export function mooring(id: NodeId, i: number, count: number): Pt {
  const [dx, dy] = !isPort(id) ? SPREAD[count - 1][i] : count === 1 ? BERTHS[id].alone : BERTHS[id].shared[i];
  return [POS[id][0] + dx, POS[id][1] + dy];
}
const road = (id: NodeId): Pt => (isPort(id) ? BERTHS[id].alone : [0, 0]);

/** Viloplatsen för ett ensamt fartyg vid en nod. */
export const anchorage = (id: NodeId): Pt => [POS[id][0] + road(id)[0], POS[id][1] + road(id)[1]];

/** Punkt mellan två grannoder, med mjuk övergång till och från redden. */
export function between(a: NodeId, b: NodeId, t: number): Pt {
  const s = SEGMENTS.get(`${a}|${b}`)!;
  const [x, y] = routePoint(s.route, s.t0 + (s.t1 - s.t0) * t);
  const [ax, ay] = road(a), [bx, by] = road(b);
  return [x + ax * (1 - t) + bx * t, y + ay * (1 - t) + by * t];
}

export function pathD(nodes: NodeId[]): string {
  let d = '', last = -1e9;
  for (let i = 0; i < nodes.length - 1; i++)
    for (let k = i ? 1 : 0; k <= 10; k++) {
      const [rx, y] = between(nodes[i], nodes[i + 1], k / 10);
      const x = wrapX(rx);
      d += `${Math.abs(x - last) > MAP_W / 2 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
      last = x;
    }
  return d;
}

/** Träffyta: så stor som möjligt utan att överlappa grannrutorna. */
export const hitRadius = (id: NodeId) =>
  Math.min(36, ...Object.keys(POS).filter(m => m !== id).map(m => Math.hypot(POS[m][0] - POS[id][0], POS[m][1] - POS[id][1]) / 2));
/** Symbolernas storlek: mindre där rutorna ligger tätt. */
export const markerScale = (id: NodeId) => Math.min(1, Math.max(0.6, hitRadius(id) / 24));
