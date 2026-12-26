import type {
  Action, ActionResult, CardOutcome, EventCard, GameConfig, GameEvent, GameState,
  GoodId, NodeId, Player, PortId, Scenario, UpgradeKind, WorldEvent, ZoneId,
} from './types';
import {
  DEMAND_FACTOR, EMBARGO_ROUNDS, EVENT_CARDS, GOODS, HUB_FACTOR, HUB_PORT, NEIGHBORS, NEUTRAL_FACTOR,
  NODES, PORTS, PRODUCE_FACTOR, SAT_MIN, SAT_RECOVER, SAT_STEP, SEAT_CASH, START_CASH, START_HOLD, UPGRADES,
  WORLD_EVENTS, ZONE_WEIGHT, isPort,
} from './data';
import { pick, rand, randInt } from './rng';
import { eventFactor, generateScenario, round5 } from './scenario';

const OPEN_CONTRACTS = 3;
const BONUS_STEPS = 3;
const MIN_START_CASH = 300;
const GAME_RNG_SALT = 0x5eaf00d; // så att partiets slump inte upprepar scenariots

const satKey = (port: PortId, good: GoodId) => `${port}:${good}`;

const eventsIn = (scenario: Scenario): WorldEvent[] =>
  scenario.worldEvents.map(id => WORLD_EVENTS.find(e => e.id === id)!);
export const worldEventsOf = (state: GameState): WorldEvent[] => eventsIn(state.scenario);

// --- Karta ---

interface Paths { dist: Record<NodeId, number>; prev: Record<NodeId, NodeId> }
const pathCache = new Map<string, Paths>(); // kartan är statisk så när som på stängda knutpunkter

/** Kortaste avstånd och föregångare från en nod till alla andra som går att nå. */
export function bfs(state: GameState, from: NodeId): Paths {
  const { closed } = state.scenario;
  const key = [from, ...closed].join();
  const cached = pathCache.get(key);
  if (cached) return cached;
  const dist: Record<NodeId, number> = { [from]: 0 };
  const prev: Record<NodeId, NodeId> = {};
  const queue = [from];
  for (const node of queue) {
    for (const next of NEIGHBORS[node]) {
      if (next in dist || closed.includes(next)) continue;
      dist[next] = dist[node] + 1;
      prev[next] = node;
      queue.push(next);
    }
  }
  const paths = { dist, prev };
  pathCache.set(key, paths);
  return paths;
}

export function legalMoves(state: GameState): NodeId[] {
  if (state.phase !== 'move') return [];
  const { dist } = bfs(state, state.players[state.current].position);
  return Object.keys(dist).filter(id => dist[id] > 0 && dist[id] <= state.steps);
}

export function pathTo(state: GameState, to: NodeId): NodeId[] {
  const from = state.players[state.current].position;
  const { dist, prev } = bfs(state, from);
  if (!(to in dist)) throw new Error(`Går inte att nå: ${to}`);
  const path = [to];
  while (path[0] !== from) path.unshift(prev[path[0]]);
  return path;
}

// --- Priser ---

export function isEmbargoed(state: GameState, port: PortId): boolean {
  return state.embargo?.port === port && state.round <= state.embargo.untilRound;
}

export function buyPrice(state: GameState, port: PortId, good: GoodId): number | null {
  const { markets, basePrices } = state.scenario;
  if (!markets[port].produces.includes(good) || isEmbargoed(state, port)) return null;
  return round5(basePrices[good] * PRODUCE_FACTOR);
}

/** Priset vid en given mättnad, eller null om hamnen inte köper varan. */
function priceAt(state: GameState, port: PortId, good: GoodId, saturation: number): number | null {
  const { markets, basePrices } = state.scenario;
  const { produces, demands } = markets[port];
  if (produces.includes(good) || isEmbargoed(state, port)) return null;
  const factor = port === HUB_PORT ? HUB_FACTOR
    : demands.includes(good) ? DEMAND_FACTOR * eventFactor(worldEventsOf(state), e => e.demandFactor)
    : NEUTRAL_FACTOR;
  return round5(basePrices[good] * factor * saturation);
}

export const sellPrice = (state: GameState, port: PortId, good: GoodId): number | null =>
  priceAt(state, port, good, state.saturation[satKey(port, good)]);

/** Säljer styckvis med fallande pris. Ger summan och mättnaden efteråt. */
function simulateSale(state: GameState, port: PortId, good: GoodId, qty: number) {
  let saturation = state.saturation[satKey(port, good)];
  let total = 0;
  for (let i = 0; i < qty; i++) {
    const price = priceAt(state, port, good, saturation);
    if (price === null) return null;
    total += price;
    saturation = Math.max(SAT_MIN, saturation * SAT_STEP);
  }
  return { total, saturation };
}

/** Vad `qty` enheter ger i hamnen, utan uppdragsbonus. Null om hamnen inte köper varan. */
export const saleValue = (state: GameState, port: PortId, good: GoodId, qty: number): number | null =>
  simulateSale(state, port, good, qty)?.total ?? null;

export function upgradeCost(state: GameState, player: Player, kind: UpgradeKind): number | null {
  const level = {
    lastrum: player.holdSize - START_HOLD,
    motor: player.engineLevel,
    vakter: player.guards ? 1 : 0,
  }[kind];
  const cost = UPGRADES[kind].costs[level];
  return cost === undefined ? null : round5(cost * eventFactor(worldEventsOf(state), e => e.upgradeFactor));
}

// --- Spelets gång ---

function addContract(s: GameState) {
  const good = pick(s, GOODS).id;
  const { id: to } = pick(s, PORTS.filter(p =>
    p.id !== HUB_PORT && !s.scenario.markets[p.id].produces.includes(good)
    && !s.contracts.some(c => c.good === good && c.to === p.id)));
  s.contracts.push({ id: s.nextContractId++, good, to, reward: 200 + 100 * randInt(s, 0, 4) });
}

export function createGame(config: GameConfig): GameState {
  const scenario = generateScenario(config.seed);
  const extraCash = eventsIn(scenario).reduce((sum, e) => sum + (e.startCash ?? 0), 0);
  const state: GameState = {
    scenario,
    players: config.players.map((p, id) => ({
      ...p, id,
      cash: Math.max(MIN_START_CASH, START_CASH + extraCash + SEAT_CASH * id),
      position: scenario.startPort, cargo: [], holdSize: START_HOLD,
      engineLevel: 0, guards: false, skipTurns: 0, gpsJammed: false,
    })),
    current: 0,
    round: 1,
    phase: 'roll',
    steps: 0,
    lastRoll: null,
    bonusMove: false,
    saturation: Object.fromEntries(PORTS.flatMap(p => GOODS.map(g => [satKey(p.id, g.id), 1]))),
    embargo: null,
    contracts: [],
    nextContractId: 1,
    goal: config.goal,
    finalRound: false,
    winner: null,
    rng: config.seed ^ GAME_RNG_SALT,
  };
  while (state.contracts.length < OPEN_CONTRACTS) addContract(state);
  return state;
}

/** Går vidare till nästa spelare som inte står över, eller avslutar spelet. */
function advanceTurn(s: GameState, events: GameEvent[]) {
  for (;;) {
    s.current = (s.current + 1) % s.players.length;
    if (s.current === 0) {
      s.round++;
      for (const key in s.saturation) s.saturation[key] = Math.min(1, s.saturation[key] + SAT_RECOVER);
      if (s.embargo && s.round > s.embargo.untilRound) s.embargo = null;
      if (s.finalRound) {
        const winner = s.players.reduce((best, p) => (p.cash > best.cash ? p : best)).id;
        s.phase = 'over';
        s.winner = winner;
        events.push({ type: 'gameOver', winner });
        return;
      }
    }
    const player = s.players[s.current];
    if (player.skipTurns === 0) break;
    player.skipTurns--;
    events.push({ type: 'skipped', player: player.id });
  }
  s.phase = 'roll';
  s.lastRoll = null;
  events.push({ type: 'turnStart', player: s.players[s.current].id, round: s.round });
}

/** Drar man ett kort om man landar på rutan nu? */
export const drawsCard = (state: GameState, node: NodeId): boolean =>
  NODES[node].zone !== undefined && !state.bonusMove;

/** Kort utan zoner kan dras överallt; zonkort bara i sina zoner, men då oftare. */
function drawCard(s: GameState, zone: ZoneId): EventCard {
  const events = worldEventsOf(s);
  const pool = EVENT_CARDS
    .filter(card => !card.zones || card.zones.includes(zone))
    .map(card => ({
      card,
      weight: card.weight * (card.zones ? ZONE_WEIGHT : 1) * eventFactor(events, e => e.cardWeight?.[card.id]),
    }));
  let r = rand(s) * pool.reduce((sum, c) => sum + c.weight, 0);
  return (pool.find(c => (r -= c.weight) < 0) ?? pool[0]).card;
}

/** Utför kortets effekt på spelaren. */
function applyCard(s: GameState, p: Player, card: EventCard): CardOutcome {
  if (card.blockable && p.guards) return { kind: 'blocked' };
  switch (card.effect) {
    case 'bonusMove':
      s.steps = BONUS_STEPS;
      s.bonusMove = true;
      s.phase = 'move';
      return { kind: 'bonusMove', steps: BONUS_STEPS };
    case 'skipTurn':
      p.skipTurns++;
      return { kind: 'skipTurn' };
    case 'loseCargo': {
      if (p.cargo.length > 0) {
        const [good] = p.cargo.splice(randInt(s, 0, p.cargo.length - 1), 1);
        return { kind: 'lostCargo', good };
      }
      const amount = Math.min(p.cash, 200);
      p.cash -= amount;
      return { kind: 'lostCash', amount };
    }
    case 'gainCash': {
      const amount = 50 * randInt(s, 3, 6);
      p.cash += amount;
      return { kind: 'gainedCash', amount };
    }
    case 'payPercent': {
      const amount = Math.min(300, round5(p.cash * 0.1));
      p.cash -= amount;
      return { kind: 'paid', amount };
    }
    case 'gainGood': {
      if (p.cargo.length < p.holdSize) {
        const good = pick(s, GOODS).id;
        p.cargo.push(good);
        return { kind: 'gainedGood', good };
      }
      p.cash += 100;
      return { kind: 'gainedCash', amount: 100 };
    }
    case 'halveNext':
      p.gpsJammed = true;
      return { kind: 'halveNext' };
    case 'embargo': {
      const port = pick(s, PORTS.filter(q => q.id !== HUB_PORT && q.id !== s.embargo?.port)).id;
      s.embargo = { port, untilRound: s.round + EMBARGO_ROUNDS };
      return { kind: 'embargo', ...s.embargo };
    }
    case 'nothing':
      return { kind: 'nothing' };
  }
}

export function applyAction(state: GameState, action: Action): ActionResult {
  const s = structuredClone(state);
  const events: GameEvent[] = [];
  const p = s.players[s.current];

  const requirePhase = (...phases: GameState['phase'][]) => {
    if (!phases.includes(s.phase)) throw new Error(`Otillåtet drag "${action.type}" i fasen "${s.phase}"`);
  };
  const requirePort = (): PortId => {
    if (!isPort(p.position)) throw new Error('Skeppet ligger inte i hamn');
    return p.position;
  };
  const requireTradePort = (): PortId => {
    const port = requirePort();
    if (isEmbargoed(s, port)) throw new Error('Hamnen är under embargo');
    return port;
  };
  const requireQty = (qty: number) => {
    if (!Number.isInteger(qty) || qty < 1) throw new Error('Ogiltigt antal');
  };

  switch (action.type) {
    case 'roll': {
      requirePhase('roll');
      const die = randInt(s, 1, 6);
      s.steps = die + p.engineLevel;
      if (p.gpsJammed) {
        s.steps = Math.ceil(s.steps / 2);
        p.gpsJammed = false;
      }
      s.lastRoll = die;
      s.phase = 'move';
      events.push({ type: 'rolled', player: p.id, die, steps: s.steps });
      break;
    }

    case 'stay':
      requirePhase('roll');
      requirePort();
      s.phase = 'port';
      break;

    case 'move': {
      requirePhase('move');
      if (!legalMoves(s).includes(action.to)) throw new Error(`Kan inte segla till ${action.to}`);
      events.push({ type: 'moved', player: p.id, path: pathTo(s, action.to) });
      const draws = drawsCard(s, action.to);
      p.position = action.to;
      s.steps = 0;
      s.bonusMove = false;
      s.phase = isPort(action.to) ? 'port' : 'done';
      if (draws) {
        const card = drawCard(s, NODES[action.to].zone!);
        events.push({ type: 'card', player: p.id, card: card.id, outcome: applyCard(s, p, card) });
      }
      break;
    }

    case 'buy': {
      requirePhase('port');
      requireQty(action.qty);
      const price = buyPrice(s, requireTradePort(), action.good);
      if (price === null) throw new Error('Varan säljs inte här');
      const total = price * action.qty;
      if (total > p.cash) throw new Error('Inte råd');
      if (p.cargo.length + action.qty > p.holdSize) throw new Error('Lastrummet är fullt');
      p.cash -= total;
      for (let i = 0; i < action.qty; i++) p.cargo.push(action.good);
      events.push({ type: 'bought', player: p.id, good: action.good, qty: action.qty, total });
      break;
    }

    case 'sell': {
      requirePhase('port');
      requireQty(action.qty);
      const { good, qty } = action;
      const port = requireTradePort();
      if (p.cargo.filter(g => g === good).length < qty) throw new Error('Så mycket har du inte i lasten');
      const sale = simulateSale(s, port, good, qty);
      if (!sale) throw new Error('Varan köps inte här');
      const { total } = sale;
      s.saturation[satKey(port, good)] = sale.saturation;
      for (let i = 0; i < qty; i++) p.cargo.splice(p.cargo.indexOf(good), 1);
      p.cash += total;
      events.push({ type: 'sold', player: p.id, good, qty, total });
      // Öppna uppdrag är unika per (vara, hamn), så högst ett kan matcha.
      const done = s.contracts.find(c => c.good === good && c.to === port);
      if (done) {
        p.cash += done.reward;
        s.contracts = s.contracts.filter(c => c !== done);
        addContract(s);
        events.push({ type: 'contract', player: p.id, contract: done });
      }
      break;
    }

    case 'upgrade': {
      requirePhase('port');
      const cost = upgradeCost(s, p, action.kind);
      if (cost === null) throw new Error('Redan fullt uppgraderad');
      if (cost > p.cash) throw new Error('Inte råd');
      p.cash -= cost;
      if (action.kind === 'lastrum') p.holdSize++;
      else if (action.kind === 'motor') p.engineLevel++;
      else p.guards = true;
      events.push({ type: 'upgraded', player: p.id, kind: action.kind, cost });
      break;
    }

    case 'endTurn': {
      requirePhase('port', 'done');
      const leader = s.players.find(q => q.cash >= s.goal);
      if (leader && !s.finalRound) {
        s.finalRound = true;
        events.push({ type: 'finalRound', player: leader.id });
      }
      advanceTurn(s, events);
      break;
    }
  }
  return { state: s, events };
}
