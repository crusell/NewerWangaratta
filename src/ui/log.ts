import type { GameEvent, GameState } from '../game/types';
import { t } from '../i18n';
import { cardText, load, money, placeName } from '../i18n/format';
import { esc } from './util';

/** Loggen sparar själva händelserna, så att den kan skrivas om på ett annat språk. */
export type LogEntry = Exclude<GameEvent, { type: 'turnStart' }>;

const LOG_MAX = 80;

/** Lägger till en händelse; försäljning av samma vara i följd slås ihop till en rad. */
export function addToLog(log: LogEntry[], e: GameEvent) {
  if (e.type === 'turnStart') return;
  const last = log[log.length - 1];
  if (e.type === 'sold' && last?.type === 'sold' && last.player === e.player && last.good === e.good)
    log[log.length - 1] = { ...e, qty: last.qty + e.qty, total: last.total + e.total };
  else log.push(e);
  if (log.length > LOG_MAX) log.shift();
}

function lineHTML(state: GameState, e: LogEntry): string {
  const name = `<b>${esc(state.players[e.type === 'gameOver' ? e.winner : e.player].name)}</b>`;
  switch (e.type) {
    case 'rolled': return t(e.steps === e.die ? 'log.rolled' : 'log.rolledSteps', { name, die: e.die, steps: e.steps });
    case 'moved': return t('log.moved', { name, place: placeName(e.path[e.path.length - 1]) ?? t('log.openSea') });
    case 'card': return `${name}: <i>${cardText(e.card, e.outcome)}</i>`;
    case 'bought': return t('log.bought', { name, load: load(e.qty, e.good), amount: money(e.total) });
    case 'sold': return t('log.sold', { name, load: load(e.qty, e.good), amount: money(e.total) });
    case 'contract': return t('log.contract', { name, port: t(`port.${e.contract.to}`), amount: money(e.contract.reward) });
    case 'upgraded': return t('log.upgraded', { name, what: t(`upgrade.${e.kind}`).toLowerCase(), amount: money(e.cost) });
    case 'skipped': return t('log.skipped', { name });
    case 'finalRound': return t('log.final', { name });
    case 'gameOver': return t('log.won', { name });
  }
}

export const logHTML = (state: GameState, log: LogEntry[]) =>
  `<section class="log"><h3>${t('log')}</h3><ol>${log.slice().reverse().map(e =>
    `<li style="--p:${state.players[e.type === 'gameOver' ? e.winner : e.player].color}">${lineHTML(state, e)}</li>`).join('')}</ol></section>`;
