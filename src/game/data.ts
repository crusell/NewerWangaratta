import type { EventCard, WorldEvent, Good, GoodId, MapNode, NodeId, Port, PortId, Route, UpgradeKind, ZoneId } from './types';

export const MAP_W = 1600;
export const MAP_H = 1000;

// Ekvirektangulär projektion, beskuren till 75°N..55°S. All kartgrafik ska använda denna.
export function project(lon: number, lat: number): [number, number] {
  return [Math.round(((lon + 180) / 360) * MAP_W), Math.round(((75 - lat) / 130) * MAP_H)];
}

// Alla belopp i spelet är miljoner kronor. En lastenhet är ett delparti i 2026 års priser.
export const GOODS: Good[] = [
  { id: 'spannmal', basePrice: 100 },
  { id: 'malm', basePrice: 120 },
  { id: 'olja', basePrice: 160 },
  { id: 'stal', basePrice: 180 },
  { id: 'kaffe', basePrice: 220 },
  { id: 'bilar', basePrice: 300 },
  { id: 'elektronik', basePrice: 400 },
];

function port(id: PortId, lon: number, lat: number, producePool: GoodId[], always: GoodId[] = []): Port {
  const [x, y] = project(lon, lat);
  return { id, x, y, always, producePool };
}

export const PORTS: Port[] = [
  port('goteborg', 11.9, 57.7, ['stal', 'elektronik'], ['bilar']),
  port('lulea', 22.2, 65.6, ['stal'], ['malm']),
  port('helsingfors', 24.9, 60.2, ['elektronik', 'malm'], ['stal']),
  port('newyork', -74, 40.7, ['spannmal', 'olja', 'bilar', 'elektronik']),
  port('houston', -95, 29.5, ['olja', 'spannmal', 'bilar']),
  port('losangeles', -118.2, 33.7, ['spannmal', 'elektronik', 'olja']),
  port('santos', -46.3, -24, ['kaffe', 'malm', 'spannmal', 'olja']),
  port('lagos', 3.4, 6.4, ['olja', 'kaffe', 'malm']),
  port('kapstaden', 18.4, -33.9, ['malm', 'bilar', 'kaffe', 'spannmal']),
  port('pireus', 23.6, 37.9, ['spannmal', 'bilar', 'olja']),
  port('dubai', 55, 25, ['olja', 'malm', 'elektronik']),
  port('mumbai', 72.8, 19, ['spannmal', 'kaffe', 'elektronik', 'bilar', 'stal']),
  // Navet: producerar inget, köper allt till något förhöjt pris (se HUB_FACTOR).
  port('singapore', 103.8, 1.3, []),
  port('shanghai', 121.5, 31.2, ['elektronik', 'bilar', 'stal']),
  port('sydney', 151.2, -33.9, ['malm', 'spannmal', 'kaffe']),
];

export const HUB_PORT: PortId = 'singapore';
export const START_CASH = 1500;
export const START_HOLD = 3;

export const PRODUCE_FACTOR = 0.6;   // inköpspris = bas * 0.6
export const DEMAND_FACTOR = 1.6;    // försäljning i hamn som efterfrågar varan
export const NEUTRAL_FACTOR = 1.0;   // försäljning i övriga hamnar
export const HUB_FACTOR = 1.15;      // HUB_PORT
export const SAT_STEP = 0.9;         // multipliceras per såld enhet
export const SAT_MIN = 0.5;
export const SAT_RECOVER = 0.05;     // per ny runda, upp till 1
export const EMBARGO_ROUNDS = 2;
export const PRICE_JITTER = 0.2;     // baspriser varierar +-20 % per scenario
export const SEAT_CASH = 200;        // extra startkassa per plats efter den första

// Världslägen. Varje scenario drar två olika, aldrig två ur samma exclusive-grupp.
export const WORLD_EVENTS: WorldEvent[] = [
  { id: 'oljekris', goodFactor: { olja: 1.6 }, exclusive: 'olja' },
  { id: 'oljeoverskott', goodFactor: { olja: 0.6 }, exclusive: 'olja' },
  { id: 'chipbrist', goodFactor: { elektronik: 1.4 } },
  { id: 'missvaxt', goodFactor: { spannmal: 1.8 } },
  { id: 'kaffefeber', goodFactor: { kaffe: 1.5 } },
  { id: 'stalboom', goodFactor: { malm: 1.7, stal: 1.4 } },
  { id: 'elbilsrace', goodFactor: { bilar: 0.7, elektronik: 1.2 } },
  { id: 'suezstangd', closed: ['suez'], exclusive: 'stangd' },
  { id: 'panamastangd', closed: ['panama'], exclusive: 'stangd' },
  { id: 'babelmandebstangd', closed: ['aden'], exclusive: 'stangd' },
  { id: 'piratvag', cardWeight: { pirater: 3 } },
  { id: 'handelskrig', cardWeight: { tullar: 3, nattligatullar: 3, embargo: 2.5 } },
  { id: 'orkansasong', cardWeight: { orkan: 3, overbord: 3 } },
  { id: 'storkrig', cardWeight: { gpsstorning: 3, skuggflotta: 2 } },
  { id: 'upptrappning', cardWeight: { dronare: 2.5, robottest: 2.5, beslag: 2.5, forsakring: 2 } },
  { id: 'hogkonjunktur', demandFactor: 1.15, exclusive: 'konjunktur' },
  { id: 'lagkonjunktur', demandFactor: 0.94, exclusive: 'konjunktur' },
  { id: 'varvskris', upgradeFactor: 1.25, exclusive: 'varv' },
  { id: 'varvsrea', upgradeFactor: 0.7, exclusive: 'varv' },
  { id: 'riskkapital', startCash: 700, exclusive: 'kapital' },
  { id: 'kreditatstramning', startCash: -500, exclusive: 'kapital' },
  { id: 'isvinter', cardWeight: { is: 3 } },
  { id: 'lugnahav', cardWeight: { lugnsjo: 3, vaderruttning: 2, orkan: 0.3 } },
];

export const UPGRADES: Record<UpgradeKind, { costs: number[] }> = {
  lastrum: { costs: [800, 1400] },
  motor: { costs: [900, 1600] },
  vakter: { costs: [60] },
};

// Zonbundna kort väger ZONE_WEIGHT gånger tyngre än sin vikt när rutan ligger i en av kortets zoner.
export const ZONE_WEIGHT = 3;

export const EVENT_CARDS: EventCard[] = [
  { id: 'vaderruttning', effect: 'bonusMove', weight: 3 },
  { id: 'fraktrusning', effect: 'gainCash', weight: 3 },
  { id: 'tullar', effect: 'payPercent', weight: 2 },
  { id: 'spotfrakt', effect: 'gainGood', weight: 2 },
  { id: 'lugnsjo', effect: 'nothing', weight: 2 },
  { id: 'overbord', effect: 'loseCargo', weight: 1 },
  { id: 'orkan', effect: 'skipTurn', weight: 2, zones: ['atlanten', 'karibien', 'stilla', 'indiska', 'sydkinesiska', 'sydatlanten'] },
  { id: 'gpsstorning', effect: 'halveNext', weight: 3, zones: ['ostersjon', 'hormuz', 'rodahavet'] },
  { id: 'skuggflotta', effect: 'skipTurn', weight: 2, zones: ['ostersjon'] },
  { id: 'kanalstopp', effect: 'skipTurn', weight: 3, zones: ['suez'] },
  { id: 'kanalavgift', effect: 'payPercent', weight: 2, zones: ['suez', 'panama'] },
  { id: 'dronare', effect: 'loseCargo', weight: 3, zones: ['rodahavet'] },
  { id: 'forsakring', effect: 'payPercent', weight: 2, zones: ['rodahavet', 'hormuz', 'adenviken'] },
  { id: 'pirater', effect: 'loseCargo', blockable: true, weight: 3, zones: ['adenviken', 'guineabukten', 'malacka'] },
  { id: 'beslag', effect: 'skipTurn', weight: 2, zones: ['hormuz'] },
  { id: 'nattligatullar', effect: 'payPercent', weight: 2 },
  { id: 'embargo', effect: 'embargo', weight: 2 },
  { id: 'robottest', effect: 'skipTurn', weight: 3, zones: ['japanskahavet', 'sydkinesiska'] },
  { id: 'vapenfrakt', effect: 'skipTurn', weight: 2, zones: ['guineabukten', 'ostersjon', 'atlanten'] },
  { id: 'is', effect: 'skipTurn', weight: 3, zones: ['bottenhavet'] },
  { id: 'torka', effect: 'skipTurn', weight: 3, zones: ['panama'] },
];

// Namngivna knutpunkter som inte är hamnar.
const JUNCTIONS: { id: NodeId; lon: number; lat: number; zone?: ZoneId }[] = [
  { id: 'gibraltar', lon: -6, lat: 36 },
  { id: 'suez', lon: 32.5, lat: 30, zone: 'suez' },
  { id: 'aden', lon: 46, lat: 12, zone: 'adenviken' },
  { id: 'panama', lon: -79.5, lat: 9, zone: 'panama' },
  { id: 'aland', lon: 19.5, lat: 59.5 },
];

// [a, b, antal sjörutor, kontrollpunkt, händelserutor: index -> zon, wrap]
type RouteDef = [NodeId, NodeId, number, [number, number], Record<number, ZoneId>, boolean?];
const ROUTE_DEFS: RouteDef[] = [
  ['goteborg', 'aland', 1, [855, 185], { 0: 'ostersjon' }],
  ['aland', 'helsingfors', 0, [906, 122], {}],
  ['aland', 'lulea', 1, [895, 84], { 0: 'bottenhavet' }],
  ['goteborg', 'newyork', 3, [780, 95], { 0: 'ostersjon', 2: 'atlanten' }],
  ['goteborg', 'gibraltar', 2, [700, 280], { 0: 'ostersjon' }],
  ['gibraltar', 'newyork', 3, [620, 250], { 1: 'atlanten' }],
  ['gibraltar', 'pireus', 1, [840, 315], {}],
  ['pireus', 'suez', 1, [915, 330], {}],
  ['suez', 'aden', 2, [980, 470], { 0: 'rodahavet', 1: 'rodahavet' }],
  ['aden', 'dubai', 1, [1104, 428], { 0: 'hormuz' }],
  ['aden', 'mumbai', 2, [1070, 480], { 0: 'adenviken' }],
  ['dubai', 'mumbai', 1, [1095, 400], {}],
  ['mumbai', 'singapore', 2, [1130, 590], { 1: 'malacka' }],
  ['aden', 'kapstaden', 4, [1130, 860], { 0: 'adenviken', 2: 'indiska' }],
  ['kapstaden', 'singapore', 5, [1275, 850], { 2: 'indiska' }],
  ['singapore', 'shanghai', 2, [1330, 470], { 0: 'sydkinesiska' }],
  ['singapore', 'sydney', 3, [1535, 675], { 1: 'stilla' }],
  ['losangeles', 'shanghai', 5, [10, 290], { 2: 'stilla', 4: 'japanskahavet' }, true],
  ['losangeles', 'sydney', 5, [40, 640], { 2: 'stilla' }, true],
  ['losangeles', 'panama', 2, [285, 525], {}],
  ['panama', 'houston', 1, [432, 412], { 0: 'karibien' }],
  ['panama', 'newyork', 2, [490, 380], { 0: 'karibien' }],
  ['houston', 'newyork', 2, [475, 480], {}],
  ['newyork', 'santos', 4, [810, 640], { 1: 'atlanten' }],
  ['santos', 'kapstaden', 3, [740, 860], { 1: 'sydatlanten' }],
  ['santos', 'lagos', 3, [720, 690], { 1: 'sydatlanten' }],
  ['lagos', 'gibraltar', 3, [600, 590], { 1: 'atlanten' }],
  ['lagos', 'kapstaden', 3, [800, 700], { 0: 'guineabukten' }],
];

export function bezier(p0: [number, number], c: [number, number], p1: [number, number], t: number): [number, number] {
  const u = 1 - t;
  return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]];
}

export const NODES: Record<NodeId, MapNode> = {};
export const ROUTES: Route[] = [];
export const NEIGHBORS: Record<NodeId, NodeId[]> = {};

function link(a: NodeId, b: NodeId) {
  (NEIGHBORS[a] ??= []).push(b);
  (NEIGHBORS[b] ??= []).push(a);
}

for (const p of PORTS) NODES[p.id] = { id: p.id, x: p.x, y: p.y, kind: 'port' };
for (const j of JUNCTIONS) {
  const [x, y] = project(j.lon, j.lat);
  NODES[j.id] = { id: j.id, x, y, kind: j.zone ? 'event' : 'sea', zone: j.zone };
}
for (const [a, b, n, ctrl, events, wrap = false] of ROUTE_DEFS) {
  const from: [number, number] = [NODES[a].x, NODES[a].y];
  const to: [number, number] = [NODES[b].x - (wrap ? MAP_W : 0), NODES[b].y];
  const ids: NodeId[] = [];
  for (let i = 0; i < n; i++) {
    const [bx, y] = bezier(from, ctrl, to, (i + 1) / (n + 1));
    const x = bx < 0 ? bx + MAP_W : bx;
    const id = `${a}~${b}~${i}`;
    const zone = events[i];
    NODES[id] = { id, x: Math.round(x), y: Math.round(y), kind: zone ? 'event' : 'sea', zone };
    ids.push(id);
  }
  const chain = [a, ...ids, b];
  for (let i = 0; i < chain.length - 1; i++) link(chain[i], chain[i + 1]);
  ROUTES.push({ a, b, ctrl, nodes: ids, wrap });
}

export const isPort = (id: NodeId): id is PortId => NODES[id]?.kind === 'port';
