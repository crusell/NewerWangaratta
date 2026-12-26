import type { GoodId, Market, PortId, Scenario, WorldEvent } from './types';
import { GOODS, HUB_PORT, PORTS, PRICE_JITTER, WORLD_EVENTS } from './data';
import { type Rng, pick, rand, sample } from './rng';

const TWO_GOODS_CHANCE = 0.7;
const MIN_PORTS_PER_GOOD = 2;

export const round5 = (n: number) => Math.round(n / 5) * 5;

/** Produkten av en faktor över världslägena; saknad faktor räknas som 1. */
export const eventFactor = (events: WorldEvent[], factor: (e: WorldEvent) => number | undefined) =>
  events.reduce((product, e) => product * (factor(e) ?? 1), 1);

function drawWorldEvents(r: Rng): WorldEvent[] {
  const first = pick(r, WORLD_EVENTS);
  const rest = WORLD_EVENTS.filter(e => e !== first && !(e.exclusive && e.exclusive === first.exclusive));
  return [first, pick(r, rest)];
}

function drawMarkets(r: Rng): Record<PortId, Market> {
  const goods = GOODS.map(g => g.id);
  return Object.fromEntries(PORTS.map(({ id, always, producePool }) => {
    if (id === HUB_PORT) return [id, { produces: [], demands: [] }];
    const two = rand(r) < TWO_GOODS_CHANCE;
    const produces = [...always, ...sample(r, producePool, (two ? 2 : 1) - always.length)];
    return [id, { produces, demands: sample(r, goods.filter(g => !produces.includes(g)), 2) }];
  })) as Record<PortId, Market>;
}

const isBalanced = (markets: Record<PortId, Market>) => GOODS.every(({ id }) =>
  (['produces', 'demands'] as const).every(side =>
    Object.values(markets).filter(m => m[side].includes(id)).length >= MIN_PORTS_PER_GOOD));

export function generateScenario(seed: number): Scenario {
  const r: Rng = { rng: seed | 0 };
  const events = drawWorldEvents(r);
  // Varje hamn utom navet producerar minst en vara, så alla duger som start.
  const startPort = pick(r, PORTS.filter(p => p.id !== HUB_PORT)).id;
  let markets = drawMarkets(r);
  while (!isBalanced(markets)) markets = drawMarkets(r);
  const basePrices = Object.fromEntries(GOODS.map(g => {
    const jitter = 1 + PRICE_JITTER * (2 * rand(r) - 1);
    return [g.id, round5(g.basePrice * jitter * eventFactor(events, e => e.goodFactor?.[g.id]))];
  })) as Record<GoodId, number>;
  return {
    seed, startPort, markets, basePrices,
    worldEvents: events.map(e => e.id),
    closed: events.flatMap(e => e.closed ?? []),
  };
}
