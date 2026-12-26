import type { GameConfig } from '../game/types';
import { langToggle, onLangChange, t } from '../i18n';
import { billions, dateTime, genitive } from '../i18n/format';
import type { Key } from '../i18n/sv';
import { DEFAULT_GOAL, GOALS, MAX_NAME, MAX_SCENARIO } from '../net/protocol';
import { MAX_SEATS, SHIP_COLORS } from '../net/room';
import { heroArt } from './hero';
import { confirmModal, showRules } from './modals';
import { MAX_SAVES, deleteSave, loadRooms, loadSaves, type Save } from './storage';
import { previewShip } from './ship';
import { esc, setHTML } from './util';

interface Seat { name: string; isAI: boolean; color: number }

export interface StartOptions {
  onStart(config: GameConfig): void;
  onContinue(save: Save): void;
  onOnline(): void;
}

/** Ram med bakgrundsbild och titel, delad mellan startskärmen och lobbyn. */
export const startFrame = (panel: string) => `<div class="start">${heroArt()}
  <div class="start-title"><h1>${t('app.title')}</h1><p>${t('app.tagline')}</p></div>
  ${panel}${langToggle()}<div class="toasts" role="status" aria-live="polite"></div></div>`;

export const goalChoices = (attrs = '') =>
  `<fieldset class="goals" ${attrs}><legend>${t('goal.legend')}</legend>${GOALS.map(g => `<label><input type="radio" name="goal" value="${g}" data-key="g-${g}" /><span>${billions(g)}</span></label>`).join('')}</fieldset>`;

/** Fältet för scenarionummer. attrs: t.ex. disabled. */
export const scenarioField = (value = '', attrs = '') =>
  `<label class="scenario">${t('scenario.label')}<input name="scenario" data-key="scenario" inputmode="numeric" pattern="[0-9]*" maxlength="${String(MAX_SCENARIO).length}" value="${value}" placeholder="${t('scenario.random')}" autocomplete="off" ${attrs} /></label>`;
/** Tar bort allt utom siffror ur fältet och returnerar det som är kvar. */
export const keepDigits = (el: HTMLInputElement) => (el.value = el.value.replace(/\D/g, ''));

const saveNames = (s: Save) => esc(s.state.players.map(p => p.name).join(', '));

/** Rad för något man kan återuppta eller ta bort. Texterna ska vara escapade. */
export const resumeRow = (id: string | number, title: string, meta: string, time: string, removeText: string, removeLabel = removeText) =>
  `<li class="resume"><button type="button" class="btn" data-key="resume-${id}" data-resume="${id}"><b>${title}</b><small>${meta}</small><small>${time}</small></button>
    <button type="button" class="remove" data-key="forget-${id}" data-forget="${id}" aria-label="${removeLabel}">${removeText}</button></li>`;

export function startScreen(root: HTMLElement, opts: StartOptions) {
  const seats: Seat[] = [
    { name: '', isAI: false, color: 0 },
    { name: '', isAI: true, color: 1 },
  ];
  let goal: number = DEFAULT_GOAL;
  let scenario = '';

  const defaultName = (i: number) => (seats[i].isAI ? t(`start.ai${i + 1}` as Key) : t('start.player', { n: i + 1 }));
  const seatRow = (s: Seat, i: number) => {
    const n = i + 1;
    return `<li class="seat">
    ${previewShip(SHIP_COLORS[s.color])}
    <input type="text" maxlength="${MAX_NAME}" data-key="name-${i}" data-name="${i}" value="${esc(s.name)}" placeholder="${defaultName(i)}" aria-label="${t('start.nameLabel', { n })}" autocomplete="off" />
    <button type="button" class="toggle" data-key="ai-${i}" data-ai="${i}" aria-pressed="${s.isAI}" aria-label="${t('start.aiLabel', { n })}"><span class="${s.isAI ? '' : 'on'}">${t('human')}</span><span class="${s.isAI ? 'on' : ''}">${t('computer')}</span></button>
    <div class="swatches" role="group" aria-label="${t('start.colorLabel', { n })}">${SHIP_COLORS.map((c, k) =>
      `<button type="button" data-key="c-${i}-${k}" data-color="${i},${k}" style="--c:${c}" aria-label="${t(`color.${k}` as Key)}" aria-pressed="${k === s.color}"></button>`).join('')}</div>
    ${seats.length > 2 ? `<button type="button" class="remove" data-remove="${i}" aria-label="${t('start.removeLabel', { n })}">×</button>` : ''}</li>`;
  };

  let form: HTMLFormElement;
  const render = () => {
    const saves = loadSaves(), rooms = loadRooms().length;
    setHTML(form, `
    ${saves.length ? `<h2>${t('saves.title')}</h2><ul class="resumes">${saves.map(s => resumeRow(s.id, saveNames(s),
      t('saves.meta', { round: s.state.round, name: esc(genitive(s.state.players[s.state.current].name)), nr: s.state.scenario.seed }),
      t('saves.at', { time: dateTime(s.savedAt) }), '×', t('saves.delete', { name: saveNames(s) }))).join('')}</ul>` : ''}
    <h2>${t('start.new')}</h2>
    <ul class="seats">${seats.map(seatRow).join('')}</ul>
    ${seats.length < MAX_SEATS ? `<button type="button" class="btn quiet" data-key="add" data-add>${t('start.add')}</button>` : ''}
    ${goalChoices()}
    ${scenarioField(scenario)}
    <div class="start-actions"><button class="btn primary big" data-key="go">${t('start.go')}</button><button type="button" class="btn primary alt big" data-online>${t('start.online')}${rooms ? ` <small>${t('rooms.count', { n: rooms })}</small>` : ''}</button></div>
    <button type="button" class="btn quiet" data-key="rules" data-rules>${t('menu.rules')}</button>`);
    form.querySelector<HTMLInputElement>(`[name=goal][value="${goal}"]`)!.checked = true;
  };

  function draw() {
    root.innerHTML = startFrame('<form class="start-panel glass"></form>');
    form = root.querySelector('form')!;
    render();
    form.addEventListener('input', onInput);
    form.addEventListener('click', onClick);
    form.addEventListener('submit', onSubmit);
  }

  function onInput(e: Event) {
    const el = e.target as HTMLInputElement;
    if (el.dataset.name) seats[+el.dataset.name].name = el.value;
    else if (el.name === 'goal') goal = +el.value;
    else if (el.name === 'scenario') scenario = keepDigits(el);
  }
  async function onClick(e: Event) {
    const d = (e.target as Element).closest<HTMLElement>('button')?.dataset;
    if (!d) return;
    if (d.ai) seats[+d.ai].isAI = !seats[+d.ai].isAI;
    else if (d.color) {
      const [i, color] = d.color.split(',').map(Number);
      const taken = seats.find(s => s.color === color);
      if (taken) taken.color = seats[i].color;
      seats[i].color = color;
    } else if (d.remove) seats.splice(+d.remove, 1);
    else if ('add' in d) seats.push({ name: '', isAI: true, color: SHIP_COLORS.findIndex((_, k) => !seats.some(s => s.color === k)) });
    else if (d.resume) return opts.onContinue(loadSaves().find(s => s.id === +d.resume!)!);
    else if (d.forget) {
      const save = loadSaves().find(s => s.id === +d.forget!)!;
      if (!(await confirmModal(t('saves.deleteTitle'), t('saves.deleteText', { name: saveNames(save), round: save.state.round }), t('saves.deleteYes')))) return;
      deleteSave(save.id);
    }
    else if ('online' in d) return opts.onOnline();
    else if ('rules' in d) return void showRules();
    else return;
    render();
  }
  async function onSubmit(e: Event) {
    e.preventDefault();
    const oldest = loadSaves()[MAX_SAVES - 1];
    if (oldest && !(await confirmModal(t('saves.fullTitle'), t('saves.fullText', { name: saveNames(oldest), round: oldest.state.round }), t('saves.fullYes')))) return;
    const nr = Number(scenario);
    opts.onStart({
      goal,
      seed: nr >= 1 ? nr : 1 + Math.floor(Math.random() * MAX_SCENARIO),
      players: seats.map((s, i) => ({ name: s.name.trim() || defaultName(i), color: SHIP_COLORS[s.color], isAI: s.isAI })),
    });
  }

  draw();
  onLangChange(draw);
}
