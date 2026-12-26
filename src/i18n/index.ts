import { en } from './en';
import { sv, type Dict, type Key } from './sv';

export type Lang = 'sv' | 'en';
type Params = Record<string, string | number>;

const LANG_KEY = 'sju-hav:lang';
const DICTS: Record<Lang, Dict> = { sv, en };

function initial(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'sv' || saved === 'en') return saved;
  } catch { /* blockerad lagring */ }
  return /^sv\b/i.test(navigator.language) ? 'sv' : 'en';
}

export let lang: Lang = initial();
let redraw: () => void = () => {};

function apply() {
  document.documentElement.lang = lang;
  document.title = t('app.title');
}

/** Slår upp en text. Parametrar sätts in som de är: escapa spelarnamn före anropet om resultatet blir HTML. */
export const t = (key: Key, params: Params = {}): string =>
  DICTS[lang][key].replace(/\{(\w+)\}/g, (_, name) => String(params[name]));

/** Skärmen som visas anger här hur den ritas om vid språkbyte. */
export const onLangChange = (fn: () => void) => { redraw = fn; };

export function setLang(next: Lang) {
  lang = next;
  try { localStorage.setItem(LANG_KEY, next); } catch { /* blockerad lagring */ }
  apply();
  redraw();
}

apply();

export const langToggle = () => `<button type="button" class="toggle lang" data-lang aria-label="${t('lang.switch')}">${(['sv', 'en'] as const)
  .map(l => `<span class="${l === lang ? 'on' : ''}">${l.toUpperCase()}</span>`).join('')}</button>`;
