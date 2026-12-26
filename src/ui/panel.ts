import type { Action, GameState, GoodId, PortId, UpgradeKind } from '../game/types';
import { UPGRADES, isPort } from '../game/data';
import { buyPrice, isEmbargoed, sellPrice, upgradeCost } from '../game/engine';
import { t } from '../i18n';
import { genitive, goodName, money, percent } from '../i18n/format';
import { goodIcon, icon, slot } from './icons';
import { shipIcon } from './ship';
import { esc } from './util';

/** Knapp som utför ett drag; läses av app.ts via data-action. */
const act = (action: Action, label: string, enabled: boolean, cls = '') =>
  `<button class="btn ${cls}" data-key="${Object.values(action).join('-')}" data-action='${JSON.stringify(action)}' ${enabled ? '' : 'disabled'}>${label}</button>`;

export function playersHTML(state: GameState, cash: (id: number) => number, offline: (id: number) => boolean): string {
  return state.players.map((p, i) => {
    const active = i === state.current && state.phase !== 'over';
    const gone = offline(p.id);
    const badges = [
      gone ? `<span class="badge warn">${t('badge.offline')}</span>` : '',
      p.engineLevel ? `<span class="badge" title="${t('upgrade.motor')}">${icon('motor')}+${p.engineLevel}</span>` : '',
      p.guards ? `<span class="badge" title="${t('upgrade.vakter')}">${icon('vakter')}</span>` : '',
      p.gpsJammed ? `<span class="badge warn">${t('badge.gps')}</span>` : '',
      p.skipTurns ? `<span class="badge warn">${t('badge.skip')}</span>` : '',
    ].join('');
    return `<li class="player ${active ? 'active' : ''} ${gone ? 'offline' : ''}" style="--p:${p.color}" ${active ? 'aria-current="true"' : ''}>
      ${shipIcon(p)}<div class="player-main"><span class="player-name">${esc(p.name)}</span><strong class="cash" data-cash="${p.id}">${money(cash(p.id))}</strong></div>
      <div class="goal-bar" title="${t('goal.title', { goal: money(state.goal) })}"><i style="width:${Math.min(100, (p.cash / state.goal) * 100)}%"></i></div>
      <div class="player-cargo">${Array.from({ length: p.holdSize }, (_, k) => slot(p.cargo[k])).join('')}<span class="badges">${badges}</span></div></li>`;
  }).join('');
}

export interface TurnView {
  /** Spelaren styrs från den här skärmen. */
  mine: boolean;
  /** Skärmen är inte låst. */
  ready: boolean;
  /** Spelaren har tappat kontakten (online). */
  absent: boolean;
}

export function turnHTML(state: GameState, { mine, ready, absent }: TurnView): string {
  const p = state.players[state.current];
  if (state.phase === 'over')
    return `<div class="turn-text"><h2>${t('turn.over')}</h2><p>${t('turn.won', { name: esc(state.players.find(q => q.id === state.winner)!.name) })}</p></div>`;
  const inPort = isPort(p.position);
  const owner = esc(genitive(p.name));
  let info = '', buttons = '';
  if (absent) {
    info = t('turn.absent');
    buttons = `<button class="btn primary" data-key="skip" data-skip ${ready ? '' : 'disabled'}>${t('turn.skip', { name: owner })}</button>`;
  } else if (!mine) info = t(p.isAI ? 'turn.ai' : 'turn.wait');
  else if (state.phase === 'roll') {
    info = inPort ? t('turn.inPort', { port: t(`port.${p.position as PortId}`) }) : t('turn.atSea');
    buttons = act({ type: 'roll' }, t('turn.roll'), ready, 'primary') + (inPort ? act({ type: 'stay' }, t('turn.stay'), ready) : '');
  } else if (state.phase === 'move') info = t('turn.move', { steps: state.steps });
  else {
    info = t(state.phase === 'port' ? 'turn.port' : 'turn.done');
    buttons = act({ type: 'endTurn' }, t('turn.end'), ready, 'primary');
  }
  const chips: string[] = [];
  if (state.phase === 'move' && state.bonusMove) chips.push(`<span class="chip good">${t('turn.extra', { steps: state.steps })}</span>`);
  else if (state.phase === 'roll' || state.phase === 'move') {
    if (p.engineLevel) chips.push(`<span class="chip good">${t('turn.engine', { n: p.engineLevel })}</span>`);
    const halved = state.phase === 'move' && state.steps < state.lastRoll! + p.engineLevel;
    if (p.gpsJammed || halved) chips.push(`<span class="chip bad">${t('turn.jammed')}</span>`);
    if (state.phase === 'move') chips.push(`<span class="chip">${t('turn.steps', { steps: state.steps })}</span>`);
  }
  return `<div class="turn-text" style="--p:${p.color}"><h2>${t('turn.of', { name: owner })}</h2><p>${info}</p><div class="chips">${chips.join('')}</div></div>
    ${buttons ? `<div class="turn-buttons">${buttons}</div>` : ''}`;
}

const contractRow = (state: GameState, c: GameState['contracts'][number], here?: PortId) => {
  const loaded = state.players[state.current].cargo.includes(c.good);
  return `<li class="contract ${here === c.to ? 'match' : ''}">${goodIcon(c.good)}<span>${t('contract.to', { good: goodName(c.good), port: `<b>${t(`port.${c.to}`)}</b>` })}${loaded ? `<small>${t('contract.loaded')}</small>` : ''}</span><strong>+${money(c.reward)}</strong></li>`;
};

export const contractsHTML = (state: GameState, here?: PortId) =>
  `<section class="contracts"><h3>${icon('contract')}${t('contracts')}</h3><ul>${state.contracts.map(c => contractRow(state, c, here)).join('')}</ul></section>`;

const lot = (g: GoodId) => t('lot.one', { lot: t(`lot.${g}`) });

export function portHTML(state: GameState, port: PortId, enabled: boolean): string {
  const p = state.players[state.current];
  const name = t(`port.${port}`);
  const closed = isEmbargoed(state, port);
  const { produces, demands } = state.scenario.markets[port];
  const free = p.holdSize - p.cargo.length;

  const buying = produces.map(g => {
    const price = buyPrice(state, port, g);
    const max = price === null ? 0 : Math.min(free, Math.floor(p.cash / price));
    return `<li class="trade">${goodIcon(g)}<span>${goodName(g)}<small>${price === null ? t('port.notrade') : t('port.each', { price: money(price) })}</small><small class="lot">${lot(g)}</small></span>
      <div class="trade-buttons">${act({ type: 'buy', good: g, qty: 1 }, t('port.buy', { n: 1 }), enabled && max >= 1)}${max > 1 ? act({ type: 'buy', good: g, qty: max }, t('port.buy', { n: max }), enabled) : ''}</div></li>`;
  }).join('');
  const selling = [...new Set(p.cargo)].map((g: GoodId) => {
    const price = sellPrice(state, port, g), n = p.cargo.filter(c => c === g).length;
    const demand = Math.round(state.saturation[`${port}:${g}`] * 100);
    const note = closed ? t('port.notrade') : price === null ? t('port.notwanted')
      : `${money(price)}${demands.includes(g) ? ` <em class="hot">▲ ${t('port.hot')}</em>` : ''}${demand < 100 ? ` <em class="low">${t('port.saturated', { p: percent(100 - demand) })}</em>` : ''}`;
    return `<li class="trade" title="${lot(g)}">${goodIcon(g)}<span>${goodName(g)}${n > 1 ? ` × ${n}` : ''}<small>${note}</small></span>
      <div class="trade-buttons">${act({ type: 'sell', good: g, qty: 1 }, t('port.sell'), enabled && price !== null)}${n > 1 ? act({ type: 'sell', good: g, qty: n }, t('port.sellAll'), enabled && price !== null) : ''}</div></li>`;
  }).join('');
  const upgrades = (Object.keys(UPGRADES) as UpgradeKind[]).map(k => {
    const cost = upgradeCost(state, p, k);
    return `<li class="trade">${icon(k)}<span>${t(`upgrade.${k}`)}<small>${t(`upgrade.${k}.desc`)}</small></span>
      <div class="trade-buttons">${cost === null ? `<span class="done">${t('port.owned')}</span>` : act({ type: 'upgrade', kind: k }, money(cost), enabled && cost <= p.cash)}</div></li>`;
  }).join('');

  return `<section class="port-panel"><header><h2>${name}</h2><span>${t(free === 1 ? 'port.cash.one' : 'port.cash', { cash: money(p.cash), free })}</span></header>
    ${closed ? `<p class="banner">${t('port.embargo')}</p>` : ''}
    <h3>${t('port.cargo')}</h3>${selling ? `<ul>${selling}</ul>` : `<p class="muted">${t('port.empty')}</p>`}
    <h3>${t('port.sale')}</h3>${buying ? `<ul>${buying}</ul>` : `<p class="muted">${t('port.hub', { port: name })}</p>`}
    <h3>${t('port.upgrades')}</h3><ul>${upgrades}</ul></section>${contractsHTML(state, port)}`;
}
