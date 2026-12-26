import { describe, expect, it } from 'vitest';
import type { Action, EventCardId, GameEvent, GameState, GoodId, NodeId, Scenario, ZoneId } from './types';
import { EMBARGO_ROUNDS, EVENT_CARDS, GOODS, HUB_PORT, NODES, PORTS, SEAT_CASH, START_CASH, START_HOLD, WORLD_EVENTS } from './data';
import { applyAction, bfs, buyPrice, createGame, isEmbargoed, legalMoves, pathTo, saleValue, sellPrice, upgradeCost, worldEventsOf } from './engine';
import { chooseAIAction } from './ai';
import { generateScenario } from './scenario';

const newGame = (seed = 1, players = 2, goal = 8000) => createGame({
  players: Array.from({ length: players }, (_, i) => ({ name: `S${i}`, color: '#fff', isAI: true })),
  goal, seed,
});

const market = (produces: GoodId[], demands: GoodId[]) => ({ produces, demands });

/** Neutralt scenario med kända marknader och oförändrade priser. */
const PLAIN: Scenario = {
  seed: 0, worldEvents: [], startPort: 'goteborg', closed: [],
  basePrices: Object.fromEntries(GOODS.map(g => [g.id, g.basePrice])) as Record<GoodId, number>,
  markets: {
    goteborg: market(['bilar', 'malm'], ['kaffe', 'elektronik']),
    lulea: market(['malm', 'stal'], ['bilar', 'spannmal']),
    helsingfors: market(['stal'], ['malm', 'olja']),
    newyork: market(['spannmal', 'olja'], ['elektronik', 'kaffe']),
    houston: market(['olja', 'spannmal'], ['bilar', 'elektronik']),
    losangeles: market(['spannmal', 'elektronik'], ['bilar', 'kaffe']),
    santos: market(['kaffe', 'malm'], ['elektronik', 'olja']),
    lagos: market(['olja', 'kaffe'], ['spannmal', 'bilar']),
    kapstaden: market(['malm', 'bilar'], ['olja', 'elektronik']),
    pireus: market(['spannmal', 'bilar'], ['olja', 'kaffe']),
    dubai: market(['olja'], ['spannmal', 'bilar']),
    mumbai: market(['spannmal', 'kaffe'], ['olja', 'malm']),
    singapore: market([], []),
    shanghai: market(['elektronik', 'bilar'], ['malm', 'olja']),
    sydney: market(['malm', 'spannmal'], ['bilar', 'elektronik']),
  },
};

function plainGame(scenario: Partial<Scenario> = {}): GameState {
  const s = newGame();
  s.scenario = { ...PLAIN, ...scenario };
  s.players.forEach(p => Object.assign(p, { position: 'goteborg', cash: START_CASH }));
  return s;
}

/** Första spelaren i hamnfas på given plats. */
function inPort(position: NodeId, patch: Partial<GameState['players'][0]> = {}): GameState {
  const s = plainGame();
  s.phase = 'port';
  s.contracts = [
    { id: 91, good: 'spannmal', to: 'dubai', reward: 300 },
    { id: 92, good: 'malm', to: 'mumbai', reward: 200 },
    { id: 93, good: 'spannmal', to: 'lagos', reward: 200 },
  ];
  Object.assign(s.players[0], { position, ...patch });
  return s;
}

function run(state: GameState, actions: Action[]) {
  const events: GameEvent[] = [];
  for (const a of actions) {
    const r = applyAction(state, a);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

function simulate(seed: number, players = 4, goal = 8000) {
  let state = newGame(seed, players, goal);
  let actions = 0;
  while (state.phase !== 'over' && actions++ < 20000) state = applyAction(state, chooseAIAction(state)).state;
  return state;
}

/** Landar på en händelseruta med givet slumpfrö. */
function land(zone: ZoneId, rng: number, patch: Partial<GameState['players'][0]> = {}) {
  const s = plainGame();
  Object.assign(s, { phase: 'move', steps: 100, rng });
  Object.assign(s.players[0], patch);
  const r = applyAction(s, { type: 'move', to: Object.values(NODES).find(n => n.zone === zone)!.id });
  const event = r.events[1];
  if (event?.type !== 'card') throw new Error('Inget kort drogs');
  return { ...r, card: event.card, outcome: event.outcome };
}

/** Provar slumpfrön tills önskat kort dras. */
function drawCard(card: EventCardId, patch: Partial<GameState['players'][0]> = {}) {
  const zone = EVENT_CARDS.find(c => c.id === card)!.zones?.[0] ?? 'atlanten';
  for (let rng = 0; rng < 1000; rng++) {
    const r = land(zone, rng, patch);
    if (r.card === card) return r;
  }
  throw new Error(`Kortet ${card} drogs aldrig`);
}

describe('createGame', () => {
  it('sätter upp startläget', () => {
    const s = newGame(5, 3);
    expect(s).toMatchObject({ phase: 'roll', round: 1, current: 0, finalRound: false, winner: null });
    expect(s.scenario).toEqual(generateScenario(5));
    const extra = worldEventsOf(s).reduce((sum, e) => sum + (e.startCash ?? 0), 0);
    for (const p of s.players) {
      expect(p).toMatchObject({
        position: s.scenario.startPort, cash: START_CASH + extra + SEAT_CASH * p.id, holdSize: START_HOLD, cargo: [],
      });
    }
    expect(Object.keys(s.saturation)).toHaveLength(PORTS.length * GOODS.length);
    expect(Object.values(s.saturation).every(v => v === 1)).toBe(true);
  });

  it('skapar tre unika, leveransbara uppdrag', () => {
    for (let seed = 0; seed < 200; seed++) {
      const { contracts, scenario } = newGame(seed);
      expect(new Set(contracts.map(c => `${c.good}:${c.to}`)).size).toBe(3);
      for (const c of contracts) {
        expect(c.to).not.toBe(HUB_PORT);
        expect(scenario.markets[c.to].produces).not.toContain(c.good);
        expect([200, 300, 400, 500, 600]).toContain(c.reward);
      }
    }
  });
});

describe('generateScenario', () => {
  const SEEDS = Array.from({ length: 2000 }, (_, i) => i + 1);

  it('är deterministisk', () => {
    for (const seed of [0, 1, 77, 2 ** 31, 4294967295]) expect(generateScenario(seed)).toEqual(generateScenario(seed));
  });

  it('ger spelbara marknader och förenliga världslägen', () => {
    for (const seed of SEEDS) {
      const { worldEvents, startPort, markets, basePrices, closed } = generateScenario(seed);
      const events = worldEvents.map(id => WORLD_EVENTS.find(e => e.id === id)!);
      const problems: string[] = [];
      const check = (ok: boolean, text: string) => { if (!ok) problems.push(text); };

      check(new Set(worldEvents).size === 2, 'två olika världslägen');
      check(!events[0].exclusive || events[0].exclusive !== events[1].exclusive, 'samma exclusive-grupp');
      check(closed.length <= 1, 'båda stänger');
      check(closed.join() === events.flatMap(e => e.closed ?? []).join(), 'closed');
      check(startPort !== HUB_PORT && markets[startPort].produces.length > 0, 'startPort');
      for (const { id, always, producePool } of PORTS) {
        const { produces, demands } = markets[id];
        if (id === HUB_PORT) {
          check(produces.length + demands.length === 0, 'navet');
          continue;
        }
        check([1, 2].includes(produces.length) && always.every(g => produces.includes(g))
          && produces.every(g => [...always, ...producePool].includes(g)), `${id} produces`);
        check(new Set([...produces, ...demands]).size === produces.length + 2, `${id} demands`);
      }
      for (const { id } of GOODS) {
        check(Object.values(markets).filter(m => m.produces.includes(id)).length >= 2, `${id} produceras`);
        check(Object.values(markets).filter(m => m.demands.includes(id)).length >= 2, `${id} efterfrågas`);
        check(basePrices[id] > 0 && basePrices[id] % 5 === 0, `${id} pris`);
      }
      expect(problems, `seed ${seed}`).toEqual([]);
    }
  });

  it('alla hamnar når varandra trots stängda knutpunkter', () => {
    const s = plainGame();
    for (const seed of SEEDS) {
      s.scenario = generateScenario(seed);
      // Grafen är oriktad, så det räcker att nå alla från en hamn.
      const { dist } = bfs(s, 'goteborg');
      expect(PORTS.filter(p => !(p.id in dist)), `seed ${seed}`).toEqual([]);
      expect(s.scenario.closed.filter(id => id in dist)).toEqual([]);
    }
  });

  it('ger tusentals olika scenarier', () => {
    const seen = new Set(Array.from({ length: 5000 }, (_, i) => {
      const { worldEvents, startPort, markets } = generateScenario(i + 1);
      return JSON.stringify([worldEvents, startPort, markets]);
    }));
    expect(seen.size).toBeGreaterThan(4500);
  });
});

describe('flytt', () => {
  it('ger bara mål inom slaget och kastar på otillåtna drag', () => {
    const start = plainGame();
    expect(legalMoves(start)).toEqual([]);
    expect(() => applyAction(start, { type: 'move', to: 'goteborg~newyork~0' })).toThrow();

    const { state } = applyAction(start, { type: 'roll' });
    const moves = legalMoves(state);
    expect(state.steps).toBe(state.lastRoll);
    expect(moves).not.toContain('goteborg');
    for (const to of moves) expect(pathTo(state, to).length - 1).toBeLessThanOrEqual(state.steps);
    expect(() => applyAction(state, { type: 'move', to: 'goteborg' })).toThrow();
    expect(() => applyAction({ ...state, steps: 1 }, { type: 'move', to: 'newyork' })).toThrow();
    expect(() => applyAction(state, { type: 'roll' })).toThrow();
  });

  it('landar i hamnfas i hamn och muterar inte indata', () => {
    const s = { ...plainGame(), phase: 'move' as const, steps: 3 };
    s.players[0].position = 'singapore';
    const before = structuredClone(s);
    const { state, events } = applyAction(s, { type: 'move', to: 'shanghai' });
    expect(s).toEqual(before);
    expect(state).toMatchObject({ phase: 'port', steps: 0 });
    expect(events).toEqual([{
      type: 'moved', player: 0, path: ['singapore', 'singapore~shanghai~0', 'singapore~shanghai~1', 'shanghai'],
    }]);
  });

  it('går aldrig genom stängda knutpunkter', () => {
    const s = { ...plainGame({ closed: ['suez'] }), phase: 'move' as const, steps: 100 };
    s.players[0].position = 'pireus';
    expect(legalMoves(s)).toContain('aden');
    expect(legalMoves(s)).not.toContain('suez');
    expect(pathTo(s, 'aden')).toContain('kapstaden');
    expect(() => applyAction(s, { type: 'move', to: 'suez' })).toThrow();
  });

  it('GPS-störning halverar nästa slag uppåt, motorn räknas in', () => {
    const s = plainGame();
    Object.assign(s.players[0], { gpsJammed: true, engineLevel: 2 });
    const { state } = applyAction(s, { type: 'roll' });
    expect(state.steps).toBe(Math.ceil((state.lastRoll! + 2) / 2));
    expect(state.players[0].gpsJammed).toBe(false);
  });
});

describe('handel', () => {
  it('bokför köp', () => {
    const { state } = applyAction(inPort('goteborg'), { type: 'buy', good: 'malm', qty: 2 });
    expect(buyPrice(state, 'goteborg', 'malm')).toBe(70);
    expect(state.players[0]).toMatchObject({ cash: START_CASH - 140, cargo: ['malm', 'malm'] });
  });

  it('stoppar otillåtna köp', () => {
    const buy = (qty: number, good: 'malm' | 'olja' = 'malm') => ({ type: 'buy', good, qty }) as const;
    expect(() => applyAction(inPort('goteborg'), buy(4))).toThrow('fullt');
    expect(() => applyAction(inPort('goteborg', { cash: 65 }), buy(1))).toThrow('råd');
    expect(() => applyAction(inPort('goteborg'), buy(1, 'olja'))).toThrow();
    expect(() => applyAction(inPort('goteborg'), buy(0))).toThrow();
    expect(() => applyAction(inPort('goteborg'), buy(-1))).toThrow();
  });

  it('säljer styckvis med fallande pris', () => {
    const s = inPort('goteborg', { cargo: ['kaffe', 'spannmal', 'kaffe'] });
    const { state, events } = applyAction(s, { type: 'sell', good: 'kaffe', qty: 2 });
    expect(events).toEqual([{ type: 'sold', player: 0, good: 'kaffe', qty: 2, total: 350 + 315 }]);
    expect(state.players[0]).toMatchObject({ cash: START_CASH + 665, cargo: ['spannmal'] });
    expect(saleValue(s, 'goteborg', 'kaffe', 2)).toBe(350 + 315);
    expect(state.saturation['goteborg:kaffe']).toBeCloseTo(0.81);
    expect(sellPrice(state, 'goteborg', 'kaffe')).toBe(285);
  });

  it('stoppar försäljning i producerande hamn och av varor man saknar', () => {
    const s = inPort('goteborg', { cargo: ['malm'] });
    expect(sellPrice(s, 'goteborg', 'malm')).toBeNull();
    expect(saleValue(s, 'goteborg', 'malm', 1)).toBeNull();
    expect(() => applyAction(s, { type: 'sell', good: 'malm', qty: 1 })).toThrow();
    expect(() => applyAction(s, { type: 'sell', good: 'spannmal', qty: 1 })).toThrow();
  });

  it('följer scenariots priser och världslägen', () => {
    const basePrices = { ...PLAIN.basePrices, kaffe: 300, malm: 200 };
    const s = plainGame({ basePrices, worldEvents: ['hogkonjunktur', 'varvskris'] });
    expect(buyPrice(s, 'goteborg', 'malm')).toBe(120);
    expect(buyPrice(s, 'goteborg', 'kaffe')).toBeNull();
    expect(sellPrice(s, 'goteborg', 'kaffe')).toBe(550);  // efterfrågad: 1.6 * 1.15
    expect(sellPrice(s, 'dubai', 'kaffe')).toBe(300);     // neutral
    expect(sellPrice(s, HUB_PORT, 'kaffe')).toBe(345);    // nav: 1.15
    expect(upgradeCost(s, s.players[0], 'motor')).toBe(1125);
  });

  it('betalar uppdrag en gång och fyller på till tre', () => {
    const s = inPort('dubai', { cargo: ['spannmal', 'spannmal'] });
    const { state, events } = applyAction(s, { type: 'sell', good: 'spannmal', qty: 2 });
    expect(events.filter(e => e.type === 'contract')).toHaveLength(1);
    expect(state.players[0].cash).toBe(START_CASH + 160 + 145 + 300);
    expect(state.contracts).toHaveLength(3);
    expect(state.contracts.map(c => c.id)).not.toContain(91);
  });
});

describe('uppgraderingar', () => {
  it('kostar rätt och går att maxa', () => {
    const s = inPort(HUB_PORT, { cash: 10000 });
    const up = (kind: 'lastrum' | 'motor' | 'vakter'): Action => ({ type: 'upgrade', kind });
    const { state } = run(s, [up('lastrum'), up('lastrum'), up('motor'), up('motor'), up('vakter')]);
    const p = state.players[0];
    expect(p).toMatchObject({ holdSize: 5, engineLevel: 2, guards: true, cash: 10000 - 800 - 1400 - 900 - 1600 - 60 });
    for (const kind of ['lastrum', 'motor', 'vakter'] as const) {
      expect(upgradeCost(state, p, kind)).toBeNull();
      expect(() => applyAction(state, up(kind))).toThrow();
    }
    expect(() => applyAction(inPort(HUB_PORT, { cash: 799 }), up('lastrum'))).toThrow('råd');
  });
});

describe('händelsekort', () => {
  it('drar bara kort som hör till zonen, och zonkort oftare', () => {
    for (const zone of new Set(Object.values(NODES).flatMap(n => n.zone ?? []))) {
      const drawn = Array.from({ length: 600 }, (_, rng) => land(zone, rng).card);
      const allowed = EVENT_CARDS.filter(c => !c.zones || c.zones.includes(zone)).map(c => c.id);
      expect([...new Set(drawn)].sort(), zone).toEqual(allowed.sort());
      // Med ZONE_WEIGHT är kanalstopp det klart vanligaste kortet i Suez.
      if (zone === 'suez') expect(drawn.filter(c => c === 'kanalstopp').length).toBeGreaterThan(600 / 5);
    }
  });

  it('världslägen ändrar kortens vikt', () => {
    const count = (worldEvents: string[]) => Array.from({ length: 600 }, (_, rng) => {
      const s = { ...plainGame({ worldEvents }), phase: 'move' as const, steps: 100, rng };
      return applyAction(s, { type: 'move', to: 'aden' }).events[1];
    }).filter(e => e.type === 'card' && e.card === 'pirater').length;
    expect(count(['piratvag'])).toBeGreaterThan(count([]) * 1.5);
  });

  it('embargo stänger en hamn för handel men inte för uppgradering, och löper ut', () => {
    const drawn = drawCard('embargo');
    const { port, untilRound } = drawn.state.embargo!;
    expect(port).not.toBe(HUB_PORT);
    expect(untilRound).toBe(1 + EMBARGO_ROUNDS);
    expect(drawn.outcome).toEqual({ kind: 'embargo', port, untilRound });

    let s = inPort('goteborg', { cash: 5000, cargo: ['kaffe'] });
    s.embargo = { port: 'goteborg', untilRound: 1 + EMBARGO_ROUNDS };
    expect(sellPrice(s, 'goteborg', 'kaffe')).toBeNull();
    expect(buyPrice(s, 'goteborg', 'malm')).toBeNull();
    expect(() => applyAction(s, { type: 'buy', good: 'malm', qty: 1 })).toThrow('embargo');
    expect(() => applyAction(s, { type: 'sell', good: 'kaffe', qty: 1 })).toThrow('embargo');
    expect(applyAction(s, { type: 'upgrade', kind: 'vakter' }).state.players[0].guards).toBe(true);

    while (s.round <= untilRound) {
      expect(isEmbargoed(s, 'goteborg')).toBe(true);
      s = applyAction({ ...s, phase: 'done' }, { type: 'endTurn' }).state;
    }
    expect(s.embargo).toBeNull();
    expect(sellPrice(s, 'goteborg', 'kaffe')).toBe(350);
  });

  it('orkan gör att spelaren står över en tur', () => {
    const { state } = drawCard('orkan');
    expect(state.players[0].skipTurns).toBe(1);
    const next = run(state, [{ type: 'endTurn' }]).state;
    next.phase = 'done';
    const { state: after, events } = applyAction(next, { type: 'endTurn' });
    expect(events).toEqual([
      { type: 'skipped', player: 0 },
      { type: 'turnStart', player: 1, round: 2 },
    ]);
    expect(after).toMatchObject({ current: 1, phase: 'roll' });
    expect(after.players[0].skipTurns).toBe(0);
  });

  it('bonusflytt ger en extra flytt utan nytt kort', () => {
    const { state } = drawCard('vaderruttning');
    expect(state).toMatchObject({ phase: 'move', steps: 3, bonusMove: true });
    state.steps = 100;
    const to = legalMoves(state).find(id => NODES[id].kind === 'event')!;
    const { state: after, events } = applyAction(state, { type: 'move', to });
    expect(events.map(e => e.type)).toEqual(['moved']);
    expect(after).toMatchObject({ phase: 'done', steps: 0, bonusMove: false });
  });

  it('pirater tar last, annars kontanter, men stoppas av vakter', () => {
    expect(drawCard('pirater', { cargo: ['olja', 'olja'] }).state.players[0]).toMatchObject({ cargo: ['olja'], cash: START_CASH });
    expect(drawCard('pirater', { cash: 150 }).state.players[0].cash).toBe(0);
    expect(drawCard('overbord', { guards: true, cargo: ['olja'] }).state.players[0].cargo).toEqual([]);
    const safe = drawCard('pirater', { guards: true, cargo: ['olja'] });
    expect(safe.state.players[0].cargo).toEqual(['olja']);
    expect(safe.outcome).toEqual({ kind: 'blocked' });
  });

  it('tullar, fraktrusning och spotfrakt bokförs', () => {
    expect(drawCard('tullar', { cash: 1000 }).state.players[0].cash).toBe(900);
    expect(drawCard('tullar', { cash: 9000 }).state.players[0].cash).toBe(8700);
    const gain = drawCard('fraktrusning').state.players[0].cash - START_CASH;
    expect([150, 200, 250, 300]).toContain(gain);
    expect(drawCard('spotfrakt').state.players[0].cargo).toHaveLength(1);
    expect(drawCard('spotfrakt', { cargo: ['olja', 'olja', 'olja'] }).state.players[0].cash).toBe(START_CASH + 100);
  });
});

describe('spelslut', () => {
  it('spelar klart rundan och utser den rikaste', () => {
    const s = inPort(HUB_PORT, { cash: 8000 });
    s.players[1].cash = 8500;
    const first = applyAction(s, { type: 'endTurn' });
    expect(first.events[0]).toEqual({ type: 'finalRound', player: 0 });
    expect(first.state).toMatchObject({ finalRound: true, phase: 'roll', current: 1 });
    const last = applyAction({ ...first.state, phase: 'done' }, { type: 'endTurn' });
    expect(last.events).toEqual([{ type: 'gameOver', winner: 1 }]);
    expect(last.state).toMatchObject({ phase: 'over', winner: 1 });
    expect(() => applyAction(last.state, { type: 'roll' })).toThrow();
  });

  it('lägst index vinner vid lika', () => {
    const s = inPort(HUB_PORT, { cash: 8000 });
    s.players[1].cash = 8000;
    s.current = 1;
    expect(applyAction(s, { type: 'endTurn' }).state.winner).toBe(0);
  });
});

describe('simulering', () => {
  it('är deterministisk', () => {
    expect(simulate(42)).toEqual(simulate(42));
    expect(simulate(42)).not.toEqual(simulate(43));
  });

  it('fyra AI-spelare når alltid spelslut', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const s = simulate(seed);
      expect(s.phase, `seed ${seed}`).toBe('over');
      expect(s.contracts).toHaveLength(3);
      expect(Math.max(...s.players.map(p => p.cash))).toBe(s.players[s.winner!].cash);
    }
  }, 30000);
});
