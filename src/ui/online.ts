import type { GameState } from '../game/types';
import { lang, onLangChange, t } from '../i18n';
import { billions, dateTime } from '../i18n/format';
import { connectRoom, createRoom, type RoomConnection } from '../net/client';
import { CODE_ALPHABET, CODE_LENGTH, CODE_PATTERN, MAX_NAME, MAX_SCENARIO, type Goal, type LobbySeat, type ServerMessage } from '../net/protocol';
import { MAX_SEATS } from '../net/room';
import { addToLog, type LogEntry } from './log';
import { NetSession } from './net-session';
import { humanCheck } from './turnstile';
import { previewShip } from './ship';
import { confirmModal } from './modals';
import { goalChoices, keepDigits, resumeRow, scenarioField, startFrame } from './start';
import { findRoom, forgetRoom, loadName, loadRooms, playable, putRoom, saveName } from './storage';
import { esc, setHTML, toast } from './util';

type Lobby = Extract<ServerMessage, { type: 'lobby' }>;

/** Plockar ut en rumskod ur det som skrivits eller klistrats in, även ur en hel länk. */
const cleanCode = (raw: string) =>
  [...(raw.match(/rum=(\w+)/i)?.[1] ?? raw).toUpperCase()].filter(c => CODE_ALPHABET.includes(c)).slice(0, CODE_LENGTH).join('');

const setUrl = (code: string | null) => history.replaceState(null, '', code ? `${location.pathname}?rum=${code}` : location.pathname);

/** Koden i adressfältet, eller null. */
export const roomFromUrl = () => {
  const raw = new URLSearchParams(location.search).get('rum');
  return raw === null ? null : cleanCode(raw);
};

export interface OnlineOptions {
  /** Rumskod från en länk, annars tom. */
  code: string;
  /** Öppnar spelskärmen. isNew är sant när spelet just startat. log är det som hänt tidigare. */
  onGame(session: NetSession, state: GameState, isNew: boolean, log: LogEntry[]): void;
  /** Tillbaka till startskärmen. */
  onExit(): void;
}

/** Skapa eller gå med i ett rum, och lobbyn fram till att spelet startar. */
export function onlineScreen(root: HTMLElement, { code: linkCode, onGame, onExit }: OnlineOptions) {
  let panel: HTMLElement;

  const frame = () => {
    root.innerHTML = startFrame('<div class="start-panel glass"></div>');
    panel = root.querySelector('.start-panel')!;
  };
  const say = (text: string, cls = '') => toast(root.querySelector<HTMLElement>('.toasts')!, `<span>${esc(text)}</span>`, cls);

  function joinStep(code: string, error = '', name = loadName()) {
    frame();
    const invited = CODE_PATTERN.test(code);
    const rooms = loadRooms();
    const mine = rooms.length ? `<section class="my-rooms"><h2>${t('rooms.title')}</h2><ul class="resumes">${rooms.map(r => resumeRow(r.code, `${r.code} <i>${t('rooms.resume')}</i>`,
      r.round === null ? t('rooms.lobby', { name: esc(r.name) }) : t('rooms.meta', { round: r.round, name: esc(r.name) }),
      t('rooms.at', { time: dateTime(r.openedAt) }), t('rooms.forget'))).join('')}</ul></section>` : '';
    panel.innerHTML = `${mine}<form class="join" novalidate><h2>${t('start.online')}</h2>
      <label>${t('room.name')}<input name="name" maxlength="${MAX_NAME}" value="${esc(name)}" autocomplete="nickname" /></label>
      <label>${t('room.code')}<input name="code" class="code-input" value="${esc(code)}" placeholder="ABCDE" autocomplete="off" autocapitalize="characters" spellcheck="false" /></label>
      <div class="human-check"></div>
      <p class="form-error" role="alert">${esc(error)}</p>
      <div class="start-actions"><button class="btn big ${invited ? 'primary' : ''}" data-join>${t('room.join')}</button><button type="button" class="btn big ${invited ? '' : 'primary'}" data-create>${t('room.create')}</button></div>
      <button type="button" class="btn quiet" data-back>${t('back')}</button></form>`;
    const form = panel.querySelector('form')!;
    const nameEl = form.querySelector<HTMLInputElement>('[name=name]')!, codeEl = form.querySelector<HTMLInputElement>('[name=code]')!;
    const errorEl = form.querySelector('.form-error')!, createEl = form.querySelector<HTMLButtonElement>('[data-create]')!;
    if (!nameEl.value) nameEl.focus();
    const joinEl = form.querySelector<HTMLButtonElement>('[data-join]')!;
    const check = humanCheck(form.querySelector<HTMLElement>('.human-check')!, lang);
    /** Hämtar ett bevis från Turnstile; knapparna är låsta under tiden. null om kontrollen inte gick. */
    const proof = async () => {
      joinEl.disabled = createEl.disabled = true;
      errorEl.textContent = t('room.checking');
      try {
        const token = await check.token();
        if (form.isConnected) errorEl.textContent = '';
        return token;
      } catch {
        joinEl.disabled = createEl.disabled = false;
        fail(t('error.botCheck'));
        return null;
      }
    };
    const go = (code: string, name: string, turnstile: string) => { check.remove(); connect(code, name, turnstile); };
    panel.querySelector('.my-rooms')?.addEventListener('click', async e => {
      const d = (e.target as Element).closest('button')?.dataset;
      if (d?.resume) { check.remove(); connect(d.resume, findRoom(d.resume)!.name); }
      else if (d?.forget && (await confirmModal(t('rooms.forgetTitle', { code: d.forget }), t('rooms.forgetText'), t('rooms.forget')))) {
        forgetRoom(d.forget);
        check.remove();
        joinStep(codeEl.value === d.forget ? '' : codeEl.value, '', nameEl.value);
      }
    });
    onLangChange(() => { check.remove(); joinStep(codeEl.value, '', nameEl.value); });

    const fail = (text: string, el?: HTMLElement) => { errorEl.textContent = text; el?.focus(); };
    const readName = () => {
      const value = nameEl.value.trim();
      if (!value) fail(t('room.needName'), nameEl);
      else saveName(value);
      return value;
    };
    codeEl.addEventListener('input', () => { codeEl.value = cleanCode(codeEl.value); });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const value = readName();
      if (!value) return;
      if (!CODE_PATTERN.test(codeEl.value)) return fail(t('room.badCode'), codeEl);
      const code = codeEl.value, token = await proof();
      if (token && form.isConnected) go(code, value, token);
    });
    createEl.addEventListener('click', async () => {
      const value = readName();
      if (!value) return;
      // Ett bevis för att skapa rummet och ett för att ta platsen: varje bevis gäller en gång.
      const first = await proof();
      if (!first) return;
      try {
        const created = await createRoom(first);
        const second = await proof();
        if (second && form.isConnected) go(created, value, second);
      } catch (e) {
        joinEl.disabled = createEl.disabled = false;
        fail(t((e as Error).message === 'botCheck' ? 'error.botCheck' : 'error.createFailed'));
      }
    });
    form.querySelector('[data-back]')!.addEventListener('click', () => { check.remove(); setUrl(null); onExit(); });
  }

  function connect(code: string, name: string, turnstile?: string) {
    let conn: RoomConnection;
    let lobby: Lobby | null = null; // satt när lobbyn visats; då är spelet nytt när det startar
    let lastError = '';
    const log = findRoom(code)?.log ?? []; // sparas med rummet, så att loggboken finns kvar när man återkommer
    const remember = (round: number | null) => putRoom({ code, name, round, openedAt: Date.now(), log });
    let scenarioTimer: ReturnType<typeof setTimeout> | undefined;
    const session = new NetSession(code, () => conn);
    const link = `${location.origin}${location.pathname}?rum=${code}`;
    const canShare = !!navigator.share && matchMedia('(pointer: coarse)').matches;

    function leave() {
      session.close();
      if (lobby) forgetRoom(code); // platsen är borta; har spelet startat behålls den
      setUrl(null);
      onExit();
    }

    const waitText = () => t(session.status === 'reconnecting' ? 'room.noContact' : 'room.moment');
    function drawConnecting() {
      frame();
      panel.innerHTML = `<h2>${t('room.connecting', { code })}</h2><p class="muted" data-wait>${waitText()}</p><button class="btn" data-leave>${t('cancel')}</button>`;
      panel.querySelector('[data-leave]')!.addEventListener('click', leave);
    }

    drawConnecting();
    onLangChange(() => { if (lobby) { drawLobby(); renderLobby(); } else drawConnecting(); });

    conn = connectRoom(code, name, {
      onLobby(msg) {
        if (session.left) return;
        session.setSeats(msg.seats);
        setUrl(code);
        if (msg.started) return; // onSync följer
        const first = !lobby;
        lobby = msg;
        if (first) remember(null);
        if (first) drawLobby();
        renderLobby();
      },
      onSync(state) {
        if (session.left) return;
        if (!playable(state)) { // rummet startades i en äldre version med andra hamnar eller varor
          session.close();
          forgetRoom(code);
          setUrl(null);
          return joinStep('', t('error.oldVersion'));
        }
        remember(state.round);
        if (session.playing) session.sync(state);
        else onGame(session, state, lobby !== null, [...log]);
      },
      onResult(state, events) {
        for (const e of events) addToLog(log, e);
        remember(state.round);
        session.result(state, events);
      },
      onError(error) {
        lastError = t(`error.${error}`);
        if (error === 'roomNotFound' || (error === 'alreadyStarted' && !session.playing)) forgetRoom(code);
        if (session.playing) session.error(lastError);
        else if (lobby) say(lastError, 'warn');
      },
      onConnection(status) {
        session.setStatus(status);
        if (session.left || session.playing) return;
        if (status === 'closed') {
          session.left = true;
          setUrl(null);
          joinStep(code, lastError || t('room.closed'));
        } else if (lobby) renderLobby();
        else if (status === 'reconnecting') panel.querySelector('[data-wait]')!.textContent = waitText();
      },
    }, turnstile);

    async function copy(text: string, done: string) {
      try {
        await navigator.clipboard.writeText(text);
        say(done, 'success');
      } catch {
        say(t('room.copyFailed', { text }), 'warn');
      }
    }

    // Varje del ritas bara om den ändrats, så att knappar inte byts ut mitt i ett klick.
    const drawn = new Map<string, string>();
    const part = (selector: string, html: string) => {
      if (drawn.get(selector) === html) return;
      drawn.set(selector, html);
      setHTML(panel.querySelector<HTMLElement>(selector)!, html);
    };

    function drawLobby() {
      frame();
      drawn.clear();
      panel.innerHTML = `<div class="room-code"><span>${t('room.code')}</span><strong>${code}</strong></div>
        <div class="start-actions share"><button class="btn" data-copy-code>${t('room.copyCode')}</button><button class="btn" data-copy-link>${t(canShare ? 'room.shareLink' : 'room.copyLink')}</button></div>
        <ul class="seats"></ul><div class="lobby-ai"></div><div class="lobby-settings"></div><div class="lobby-start"></div>
        <button class="btn quiet" data-leave>${t('room.leave')}</button>`;
      panel.addEventListener('click', e => {
        const d = (e.target as Element).closest<HTMLElement>('button')?.dataset;
        if (!d) return;
        if ('copyCode' in d) void copy(code, t('room.codeCopied'));
        else if ('copyLink' in d) {
          if (canShare) navigator.share({ title: t('app.title'), text: t('room.shareText', { code }), url: link }).catch(() => { /* avbruten delning */ });
          else void copy(link, t('room.linkCopied'));
        } else if ('addAi' in d) conn.addAI();
        else if ('removeAi' in d) conn.removeAI();
        else if (d.kick) conn.kick(+d.kick);
        else if ('start' in d) { sendScenario(); conn.start(); }
        else if ('leave' in d) leave();
      });
      panel.addEventListener('change', e => { if ((e.target as HTMLInputElement).name === 'scenario') sendScenario(); });
      panel.addEventListener('input', e => {
        const el = e.target as HTMLInputElement;
        if (el.name === 'goal') conn.setGoal(+el.value as Goal);
        else if (el.name === 'scenario') {
          keepDigits(el);
          clearTimeout(scenarioTimer);
          scenarioTimer = setTimeout(sendScenario, 500);
        }
      });
    }

    function sendScenario() {
      clearTimeout(scenarioTimer);
      scenarioTimer = undefined;
      const el = panel.querySelector<HTMLInputElement>('[name=scenario]');
      if (!el || session.left || session.playing) return;
      const nr = Number(el.value);
      const seed = nr >= 1 && nr <= MAX_SCENARIO ? nr : null;
      if (seed !== lobby!.scenario) conn.setScenario(seed);
    }

    function seatRow(s: LobbySeat, i: number, host: boolean) {
      const tags = [
        i === conn.you ? `<span class="tag you">${t('room.you')}</span>` : '',
        s.isHost ? `<span class="tag">${t('room.host')}</span>` : '',
        s.isAI ? `<span class="tag">${t('computer')}</span>` : '',
        s.isAI ? '' : `<span class="conn" data-status="${s.connected ? 'connected' : 'closed'}">${t(s.connected ? 'status.connected' : 'status.closed')}</span>`,
      ].join('');
      return `<li class="seat lobby-seat ${s.connected ? '' : 'offline'}">${previewShip(s.color)}
        <b>${esc(s.name)}</b><span class="tags-row">${tags}</span>${host && !s.connected ? `<button class="btn" data-key="kick-${i}" data-kick="${i}">${t('room.kick')}</button>` : ''}</li>`;
    }

    function renderLobby() {
      const { seats, goal, scenario } = lobby!;
      const online = session.status === 'connected';
      const host = !!seats[conn.you]?.isHost;
      const off = online ? '' : 'disabled';
      part('.seats', seats.map((s, i) => seatRow(s, i, host)).join(''));
      part('.lobby-ai', !host ? '' : `${seats.length < MAX_SEATS ? `<button class="btn quiet" data-key="add-ai" data-add-ai ${off}>${t('room.addAI')}</button>` : ''}
        ${seats.some(s => s.isAI) ? `<button class="btn quiet" data-key="remove-ai" data-remove-ai ${off}>${t('room.removeAI')}</button>` : ''}`);
      part('.lobby-settings', host
        ? `${goalChoices(off)}${scenarioField('', off)}`
        : `<p>${t('room.goal', { goal: billions(goal) })} ${scenario === null ? t('room.randomScenario') : t('room.scenario', { nr: scenario })}</p>`);
      if (host) {
        panel.querySelector<HTMLInputElement>(`[name=goal][value="${goal}"]`)!.checked = true;
        const el = panel.querySelector<HTMLInputElement>('[name=scenario]')!;
        if (document.activeElement !== el && !scenarioTimer) el.value = scenario === null ? '' : String(scenario);
      }
      part('.lobby-start', !online ? `<p class="waiting">${t('room.lost')}</p>`
        : host ? `<button class="btn primary big" data-key="start" data-start ${seats.length < 2 ? 'disabled' : ''}>${t('room.start')}</button>${seats.length < 2 ? `<p class="muted">${t('room.needTwo')}</p>` : ''}`
        : `<p class="waiting">${t('room.waiting')}</p>`);
    }
  }

  const known = findRoom(linkCode);
  if (known) connect(known.code, known.name);
  else joinStep(linkCode);
}
