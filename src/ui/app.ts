import type { Action, GameEvent, GameState, PortId } from '../game/types';
import { NODES } from '../game/data';
import { createGame, worldEventsOf } from '../game/engine';
import { lang, langToggle, onLangChange, setLang, t } from '../i18n';
import { cardText, genitive, money, worldEventName, worldEventText } from '../i18n/format';
import { Dice } from './dice';
import { icon, iconDefs, goodIcon, worldEventIcon } from './icons';
import { addToLog, logHTML, type LogEntry } from './log';
import { MapView } from './map';
import { showBriefing, showCard, showGameOver, showRules } from './modals';
import { onlineScreen, roomFromUrl } from './online';
import { contractsHTML, playersHTML, portHTML, turnHTML } from './panel';
import { LocalSession, type Result, type Session } from './session';
import { startScreen } from './start';
import { deleteSave, forgetRoom, putSave, type Save } from './storage';
import { esc, fromHTML, setHTML, toast as showToast, tween } from './util';

const CATCH_UP = 25; // så många resultat i kö innan animationerna hoppas över

export function startApp(root: HTMLElement) {
  document.body.prepend(fromHTML<SVGSVGElement>(iconDefs()));
  document.addEventListener('click', e => {
    if ((e.target as Element).closest('[data-lang]')) setLang(lang === 'sv' ? 'en' : 'sv');
  });

  const playLocal = (save: Save, isNew: boolean) => {
    const log = [...save.log]; // ligger före spelskärmens logg, som fylls på i takt med animationerna
    const persist = ({ state, events }: Result) => {
      for (const e of events) addToLog(log, e);
      // Ett avslutat spel finns inte kvar bland de sparade.
      if (state.phase === 'over') deleteSave(save.id);
      else putSave({ id: save.id, savedAt: Date.now(), state, log });
    };
    persist({ state: save.state, events: [] });
    const session = new LocalSession(save.state, persist);
    const ready = openGame(root, { session, state: save.state, log: save.log, isNew, onExit: showStart });
    void ready.then(() => session.start());
  };
  const showStart = () => startScreen(root, {
    onStart: config => playLocal({ id: Date.now(), savedAt: 0, state: createGame(config), log: [] }, true),
    onContinue: save => playLocal(save, false),
    onOnline: () => showOnline(''),
  });
  const showOnline = (code: string) => onlineScreen(root, {
    code,
    onGame: (session, state, isNew, log) => void openGame(root, {
      session, state, isNew, log,
      onExit: finished => {
        if (finished) forgetRoom(session.code);
        history.replaceState(null, '', location.pathname);
        showStart();
      },
    }),
    onExit: showStart,
  });
  const linked = roomFromUrl();
  if (linked === null) showStart();
  else showOnline(linked);
}

export interface GameOptions {
  session: Session;
  state: GameState;
  log: LogEntry[];
  /** Visar Världsläget innan spelet börjar. */
  isNew: boolean;
  /** Tillbaka till startskärmen. finished: partiet är färdigspelat. */
  onExit(finished: boolean): void;
}

/** Spelskärmen. Känner bara till Session, inte var resultaten räknas fram. Löftet uppfylls när genomgången är stängd. */
export async function openGame(root: HTMLElement, { session, state: initial, log, isNew, onExit }: GameOptions) {
  let state = initial;
  let alive = true;
  let opening = true;    // genomgången är inte stängd än
  let awaiting = false;  // ett drag är skickat men inte besvarat; ändras bara av setAwaiting
  let focusKey: string | undefined; // knappen som hade fokus när draget skickades
  let pending = 0;       // resultat som tagits emot men inte spelats färdigt
  let epoch = 0;         // ökar när läget ersätts; äldre resultat hoppas då över
  let overShown = false;
  let queue: Promise<void> = Promise.resolve();
  const cash = new Map(state.players.map(p => [p.id, p.cash]));
  const { online } = session;

  // Byggs av build() och byggs om vid språkbyte.
  let map: MapView, dice: Dice;
  let playersEl: HTMLElement, turnEl: HTMLElement, infoEl: HTMLElement, toasts: HTMLElement;

  const isLocal = (id: number) => session.localSeats === 'all' || session.localSeats.includes(id);
  const locked = () => opening || awaiting || pending > 0 || (!!online && online.status !== 'connected');
  const offline = (id: number) => !!online && online.seats[id]?.connected === false;
  const name = (id: number) => `<b>${esc(state.players[id].name)}</b>`;
  const toast = (html: string, cls = '') => showToast(toasts, html, cls);

  function build() {
    root.innerHTML = `<div class="game ${online ? 'is-online' : ''}">
    <header class="topbar"><h1>${t('app.title')}</h1>
      ${online ? `<span class="chip room"><span class="word">${t('room')}</span> <b>${online.code}</b><span class="conn" role="status"></span></span>` : ''}
      <button class="chip" data-menu="world"><span class="word">${t('scenario.word')}</span> ${t('scenario.nr', { nr: state.scenario.seed })}</button>
      <div class="world-chips">${worldEventsOf(state).map(e => `<button class="chip" data-menu="world" title="${worldEventText(e)}">${icon(worldEventIcon(e))}${worldEventName(e)}</button>`).join('')}</div>
      <nav><button class="btn quiet" data-menu="world">${t('menu.world')}</button><button class="btn quiet" data-menu="rules">${t('menu.rules')}</button><button class="btn quiet" data-menu="pause">${t(online ? 'menu.pause' : 'menu.save')}</button></nav>${langToggle()}</header>
    <ul class="players"></ul><div class="map-slot"></div>
    <aside class="side"><section class="turn glass"><div class="dice-slot"></div><div class="turn-body"></div></section><div class="info glass"></div></aside>
    <div class="toasts" role="status" aria-live="polite"></div></div>`;
    const $ = (s: string) => root.querySelector<HTMLElement>(s)!;
    playersEl = $('.players'); turnEl = $('.turn-body'); infoEl = $('.info'); toasts = $('.toasts');
    map = new MapView(state, to => dispatch({ type: 'move', to }));
    $('.map-slot').append(map.el);
    dice = new Dice(state.lastRoll ?? 6);
    $('.dice-slot').append(dice.el);
    root.firstElementChild!.addEventListener('click', onClick);
    render();
    map.center(state.players[state.current].position, false);
  }

  /** Enda vägen för spelarens drag. */
  function dispatch(action: Action) {
    if (locked() || !isLocal(state.players[state.current].id)) return;
    setAwaiting(true);
    session.send(action);
  }

  /** Låser eller låser upp skärmen kring ett drag. Finns det resultat i kön ritas skärmen om när de spelats upp. */
  function setAwaiting(v: boolean) {
    if (v) focusKey = (document.activeElement as HTMLElement | null)?.dataset.key;
    awaiting = v;
    if (!pending) render();
  }

  function tickCash() {
    for (const p of state.players) {
      const from = cash.get(p.id)!;
      if (from === p.cash) continue;
      cash.set(p.id, p.cash);
      const shown = state;
      const el = playersEl.querySelector<HTMLElement>(`[data-cash="${p.id}"]`)!;
      el.classList.add(p.cash > from ? 'up' : 'down');
      void tween(650, k => { if (state === shown) el.textContent = money(Math.round(from + (p.cash - from) * k)); });
    }
  }

  function renderPlayers() {
    playersEl.innerHTML = playersHTML(state, id => cash.get(id)!, offline);
    if (!online) return;
    const el = root.querySelector<HTMLElement>('.room .conn')!;
    el.dataset.status = online.status;
    el.textContent = t(`status.${online.status}`);
  }

  function render() {
    const p = state.players[state.current];
    const mine = state.phase !== 'over' && isLocal(p.id);
    const ready = !locked();
    renderPlayers();
    tickCash();
    setHTML(turnEl, turnHTML(state, { mine, ready, absent: !mine && offline(p.id) }));
    const inPort = mine && state.phase === 'port';
    if (infoEl.classList.toggle('in-port', inPort)) setHTML(infoEl, portHTML(state, p.position as PortId, ready));
    else infoEl.innerHTML = contractsHTML(state) + logHTML(state, log);
    map.render(state, mine && ready);
    if (ready && focusKey) { // en avstängd knapp tappar fokus
      if (document.activeElement === document.body) root.querySelector<HTMLElement>(`[data-key="${focusKey}"]`)?.focus({ preventScroll: true });
      focusKey = undefined;
    }
  }

  /** Animerar en händelse och skriver den i loggen. fast: bara loggen. */
  async function playEvent(e: GameEvent, next: GameState, cashShown: boolean, fast: boolean) {
    if (!fast && e.type === 'rolled') await dice.roll(e.die);
    if (!fast && e.type === 'moved') await map.animateMove(e.player, e.path);
    addToLog(log, e);
    if (fast) return;
    switch (e.type) {
      case 'card': {
        await showCard(e.card, cardText(e.card, e.outcome), NODES[next.players[e.player].position].zone!, state.players[e.player].name, !isLocal(e.player));
        const diff = next.players[e.player].cash - state.players[e.player].cash;
        if (diff && !cashShown) map.floatCash(e.player, diff);
        break;
      }
      case 'bought': return map.floatCash(e.player, -e.total);
      case 'sold': return map.floatCash(e.player, e.total);
      case 'upgraded': return map.floatCash(e.player, -e.cost);
      case 'contract':
        return toast(`${goodIcon(e.contract.good)}<span>${t('toast.contract', { port: t(`port.${e.contract.to}`) })}<strong>+${money(e.contract.reward)}</strong></span>`, 'success');
      case 'skipped': return toast(`<span>${t('toast.skipped', { name: name(e.player) })}</span>`, 'warn');
      case 'finalRound': return toast(`<span>${t('toast.final', { name: name(e.player) })}</span>`, 'warn');
      case 'turnStart':
        map.center(next.players[e.player].position);
        if (!isLocal(e.player)) return;
        if (online) toast(`<span>${t('toast.yourTurn')}</span>`);
        else if (next.players.filter(p => isLocal(p.id)).length > 1) toast(`<span>${t('turn.of', { name: esc(genitive(next.players[e.player].name)) })}</span>`);
    }
  }

  /** Köar något som ska spelas upp. Skärmen är låst tills kön är tom. */
  function enqueue(task: () => Promise<void> | void): Promise<void> {
    pending++;
    return (queue = queue.then(task).then(() => {
      pending--;
      if (!alive) return;
      render();
      void showOver();
    }));
  }

  /** Spelar upp händelserna och visar sedan läget. Gör inga antaganden om var resultatet kommer ifrån. */
  function playResult({ state: next, events }: Result): Promise<void> {
    const from = epoch;
    const played = enqueue(async () => {
      const trades = events.some(e => 'total' in e || 'cost' in e);
      // Dold flik eller lång kö, till exempel efter en lång paus i genomgången: hinn ikapp.
      const fast = document.hidden || pending > CATCH_UP;
      for (const e of events) {
        if (!alive || from !== epoch) return;
        await playEvent(e, next, trades, fast);
      }
      if (!alive || from !== epoch) return;
      state = next;
      if (fast && next.lastRoll) dice.show(next.lastRoll);
    });
    setAwaiting(false);
    return played;
  }

  async function showOver() {
    if (state.phase !== 'over' || overShown || opening || pending) return;
    overShown = true;
    if (await showGameOver(state, t(online ? 'over.start' : 'over.again'))) exit();
  }

  function exit() {
    if (!alive) return;
    alive = false;
    session.close();
    map.destroy();
    onExit(state.phase === 'over');
  }

  function onClick(e: Event) {
    const el = (e.target as Element).closest<HTMLElement>('[data-action],[data-menu],[data-skip]');
    if (!el) return;
    const { action, menu } = el.dataset;
    if (action) dispatch(JSON.parse(action) as Action);
    else if (menu === 'world') void showBriefing(state);
    else if (menu === 'rules') void showRules();
    else if (menu === 'pause') exit(); // lokala spel sparas efter varje drag; online väntar platsen på servern
    else if (!locked()) {
      setAwaiting(true);
      online!.skipAbsent();
    }
  }

  session.onResult(playResult);
  online?.attach({
    sync(next) {
      epoch++;
      void enqueue(() => { state = next; });
      setAwaiting(false);
    },
    error(message) {
      toast(`<span>${esc(message)}</span>`, 'warn');
      setAwaiting(false);
    },
    refresh() {
      if (pending) renderPlayers(); // resten ritas när kön är tom
      else render();
    },
  });
  build();
  onLangChange(() => { map.destroy(); build(); });
  if (isNew) await (queue = showBriefing(state, t('start.go'))); // resultat som kommer under tiden väntar i kön
  opening = false;
  render();
  void showOver();
}
