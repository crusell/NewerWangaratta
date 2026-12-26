import type { Action, GameState, GoodId, NodeId, Player, PortId, UpgradeKind } from './types';
import { PORTS, UPGRADES, isPort } from './data';
import { bfs, buyPrice, drawsCard, legalMoves, saleValue, sellPrice, upgradeCost } from './engine';

const CASH_RESERVE = 100;
const UPGRADE_MARGIN = 600;
const STEP_COST = 60;        // Mkr per ruta kvar till målhamnen
const ARRIVAL_BONUS = 200;   // att nå målhamnen redan nu
const EVENT_PENALTY = 60;    // risk för pirater med last ombord

const contractReward = (s: GameState, port: PortId, good: GoodId) =>
  s.contracts.find(c => c.to === port && c.good === good)?.reward ?? 0;

/** Hur många enheter som är värda att sälja: till minst grundpris, eller den första mot ett uppdrag. */
function unitsWorthSelling(s: GameState, p: Player, port: PortId, good: GoodId): number {
  if (sellPrice(s, port, good) === null) return 0;
  const units = p.cargo.filter(g => g === good).length;
  let qty = contractReward(s, port, good) > 0 ? 1 : 0;
  const nextPrice = () => saleValue(s, port, good, qty + 1)! - saleValue(s, port, good, qty)!;
  while (qty < units && nextPrice() >= s.scenario.basePrices[good]) qty++;
  return qty;
}

/** Värdet av att sälja lasten i hamnen, inklusive uppdrag. */
function cargoValue(s: GameState, p: Player, port: PortId): number {
  let value = 0;
  for (const good of new Set(p.cargo)) {
    const qty = unitsWorthSelling(s, p, port, good);
    if (qty > 0) value += saleValue(s, port, good, qty)! + contractReward(s, port, good);
  }
  return value;
}

/** Bästa köp i hamnen: vara, antal, och förväntad vinst minus seglatsen till bästa köpare. */
function bestPurchase(s: GameState, p: Player, port: PortId) {
  let best: { good: GoodId; qty: number; profit: number } | null = null;
  const { dist } = bfs(s, port);
  for (const good of s.scenario.markets[port].produces) {
    const cost = buyPrice(s, port, good);
    if (cost === null) continue; // embargo
    const qty = Math.min(p.holdSize - p.cargo.length, Math.floor((p.cash - CASH_RESERVE) / cost));
    if (qty < 1) continue;
    const profit = Math.max(...PORTS.map(q =>
      qty * ((sellPrice(s, q.id, good) ?? 0) - cost) - STEP_COST * dist[q.id]));
    if (profit > (best?.profit ?? 0)) best = { good, qty, profit };
  }
  return best;
}

function chooseMove(s: GameState, p: Player): NodeId {
  const selling = PORTS.map(port => ({ port: port.id, value: cargoValue(s, p, port.id) }));
  const targets = (selling.some(t => t.value > 0)
    ? selling
    : PORTS.map(port => ({ port: port.id, value: bestPurchase(s, p, port.id)?.profit ?? 0 }))
  ).filter(t => t.value > 0);

  const score = (node: NodeId): number => {
    const isEvent = drawsCard(s, node);
    // Pank och utan last: händelserutor är enda vägen tillbaka.
    if (targets.length === 0) return isEvent ? 1 : 0;
    const { dist } = bfs(s, node);
    const best = Math.max(...targets.map(t =>
      t.value - STEP_COST * dist[t.port] + (dist[t.port] === 0 ? ARRIVAL_BONUS : 0)));
    return best - (isEvent && p.cargo.length > 0 && !p.guards ? EVENT_PENALTY : 0);
  };

  let best = { node: '', score: -Infinity };
  for (const node of legalMoves(s)) {
    const value = score(node);
    if (value > best.score) best = { node, score: value };
  }
  return best.node;
}

function choosePortAction(s: GameState, p: Player, port: PortId): Action {
  for (const good of p.cargo) {
    const qty = unitsWorthSelling(s, p, port, good);
    if (qty > 0) return { type: 'sell', good, qty };
  }

  // Målet nått eller sista rundan: bara kontanter räknas.
  if (s.finalRound || p.cash >= s.goal) return { type: 'endTurn' };

  const purchase = bestPurchase(s, p, port);
  if (purchase) return { type: 'buy', good: purchase.good, qty: purchase.qty };

  const kind = (Object.keys(UPGRADES) as UpgradeKind[]).find(k => {
    const cost = upgradeCost(s, p, k);
    return cost !== null && p.cash >= cost + UPGRADE_MARGIN;
  });
  return kind ? { type: 'upgrade', kind } : { type: 'endTurn' };
}

export function chooseAIAction(state: GameState): Action {
  const p = state.players[state.current];
  const port = isPort(p.position) ? p.position : null;
  switch (state.phase) {
    case 'roll': {
      // Tom båt i en hamn med lönsamt köp (t.ex. vid start): lasta först.
      const trade = port && (p.cargo.length > 0
        ? cargoValue(state, p, port) > 0
        : !state.finalRound && bestPurchase(state, p, port));
      return { type: trade ? 'stay' : 'roll' };
    }
    case 'move':
      return { type: 'move', to: chooseMove(state, p) };
    case 'port':
      return choosePortAction(state, p, port!);
    default:
      return { type: 'endTurn' };
  }
}
