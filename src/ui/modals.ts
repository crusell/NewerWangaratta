import type { EventCardId, GameState, ZoneId } from '../game/types';
import { GOODS, HUB_PORT, PORTS } from '../game/data';
import { worldEventsOf } from '../game/engine';
import { t } from '../i18n';
import { goodName, money, percent, worldEventName, worldEventText } from '../i18n/format';
import { cardArt } from './art';
import { goodIcon, icon, worldEventIcon } from './icons';
import { previewShip, shipIcon } from './ship';
import { ZONE_COLOR } from './map';
import { esc, openModal, sleep } from './util';

const AI_CARD_MS = 1900;

/** Visar nyhetskortet tills spelaren stänger det, eller en kort stund när någon annan spelar. */
export function showCard(card: EventCardId, text: string, zone: ZoneId, who: string, auto: boolean): Promise<void> {
  return new Promise(resolve => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      modal.close();
      resolve();
    };
    const modal = openModal(`<article class="news" style="--zone:${ZONE_COLOR[zone]}">
      <header><strong>${t('news.header')}</strong><span>${t(`zone.${zone}`)}</span></header>
      ${cardArt(card)}
      <div class="news-body"><h2>${t(`card.${card}.name`)}</h2><p>${esc(text)}</p></div>
      <footer><span>${esc(who)}</span>${auto ? '' : `<button class="btn primary" autofocus>${t('continue')}</button>`}</footer></article>`, 'news-modal', finish);
    modal.el.querySelector('button')?.addEventListener('click', finish);
    if (auto) void sleep(AI_CARD_MS).then(finish);
  });
}

function infoModal(body: string, className: string, button: string): Promise<void> {
  return new Promise(resolve => {
    const finish = () => { modal.close(); resolve(); };
    const modal = openModal(`<div class="sheet">${body}<div class="sheet-foot"><button class="btn primary" data-close autofocus>${button}</button></div></div>`, className, finish);
    modal.el.querySelector('[data-close]')!.addEventListener('click', finish);
  });
}

export function showBriefing(state: GameState, button = t('close')): Promise<void> {
  const { scenario } = state;
  const goods = GOODS.map(g => {
    const price = scenario.basePrices[g.id], diff = price - g.basePrice;
    const cls = diff > 0 ? 'up' : diff < 0 ? 'down' : '';
    return `<li>${goodIcon(g.id)}<span>${goodName(g.id)}<small>${t(`lot.${g.id}`)}</small></span><b>${money(price)}</b><em class="${cls}">${diff > 0 ? '▲' : diff < 0 ? '▼' : '='} ${percent(Math.abs(Math.round((diff / g.basePrice) * 100)))}</em></li>`;
  }).join('');
  const markets = PORTS.map(p => {
    const m = scenario.markets[p.id];
    return `<tr><th scope="row">${t(`port.${p.id}`)}</th>${p.id === HUB_PORT
      ? `<td colspan="2">${t('brief.hub')}</td>`
      : `<td>${m.produces.map(goodIcon).join('')}</td><td>${m.demands.map(goodIcon).join('')}</td>`}</tr>`;
  }).join('');
  return infoModal(`<h2>${t('brief.title')}</h2><p class="muted">${t('brief.intro', { nr: scenario.seed, port: t(`port.${scenario.startPort}`) })}</p>
    <div class="world-events">${worldEventsOf(state).map(e => `<section>${icon(worldEventIcon(e))}<div><h3>${worldEventName(e)}</h3><p>${worldEventText(e)}</p></div></section>`).join('')}</div>
    <div class="briefing-cols"><section><h3>${t('brief.prices')}</h3><p class="muted">${t('brief.pricesNote')}</p><ul class="base-prices">${goods}</ul></section>
    <section><h3>${t('brief.markets')}</h3><table class="markets"><thead><tr><th scope="col">${t('brief.port')}</th><th scope="col">${t('brief.sells')}</th><th scope="col">${t('brief.wants')}</th></tr></thead><tbody>${markets}</tbody></table></section></div>`, 'briefing', button);
}

export const showRules = () => infoModal(t('rules.body'), 'rules', t('close'));

export function confirmModal(title: string, text: string, yes: string): Promise<boolean> {
  return new Promise(resolve => {
    const finish = (v: boolean) => { modal.close(); resolve(v); };
    const modal = openModal(`<div class="sheet"><h2>${title}</h2><p>${text}</p><div class="sheet-foot"><button class="btn" data-no autofocus>${t('cancel')}</button><button class="btn danger" data-yes>${yes}</button></div></div>`, 'confirm', () => finish(false));
    modal.el.querySelector('[data-no]')!.addEventListener('click', () => finish(false));
    modal.el.querySelector('[data-yes]')!.addEventListener('click', () => finish(true));
  });
}

/** Slutskärm. Returnerar true om spelaren väljer huvudknappen, annars visas kartan. */
export function showGameOver(state: GameState, button: string): Promise<boolean> {
  const winner = state.players.find(p => p.id === state.winner)!;
  const ranking = [winner, ...state.players.filter(p => p !== winner).sort((a, b) => b.cash - a.cash)];
  const rounds = state.round - 1;
  const confetti = Array.from({ length: 36 }, (_, i) =>
    `<i style="left:${(i * 37) % 100}%;background:${['#5fe3e8', '#ffb547', '#ff5d5d', '#35d48f', '#a487ff'][i % 5]};animation-delay:${((i * 13) % 20) / 10}s;animation-duration:${2.6 + ((i * 7) % 14) / 10}s"></i>`).join('');
  return new Promise(resolve => {
    const finish = (again: boolean) => { modal.close(); resolve(again); };
    const modal = openModal(`<div class="sheet over"><div class="confetti" aria-hidden="true">${confetti}</div>
      <div class="winner-ship">${previewShip(winner.color, 5)}</div>
      <h2>${t('over.title', { name: esc(winner.name) })}</h2><p class="muted">${t(rounds === 1 ? 'over.after.one' : 'over.after', { cash: money(winner.cash), rounds, nr: state.scenario.seed })}</p>
      <ol class="ranking">${ranking.map((p, i) => `<li style="--p:${p.color}"><b>${i + 1}</b>${shipIcon(p)}<span>${esc(p.name)}</span><strong>${money(p.cash)}</strong></li>`).join('')}</ol>
      <div class="sheet-foot"><button class="btn" data-map>${t('over.map')}</button><button class="btn primary" data-again autofocus>${button}</button></div></div>`, 'game-over', () => finish(false));
    modal.el.querySelector('[data-map]')!.addEventListener('click', () => finish(false));
    modal.el.querySelector('[data-again]')!.addEventListener('click', () => finish(true));
  });
}
