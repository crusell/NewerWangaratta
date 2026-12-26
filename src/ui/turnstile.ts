/// <reference types="vite/client" />
// Cloudflare Turnstile: visar att det sitter en människa vid skärmen innan ett rum skapas eller en plats tas.
import { TURNSTILE_ACTION } from '../net/protocol';

/** Publik nyckel. I utveckling används Cloudflares testnyckel, som alltid godkänner. */
const SITEKEY = import.meta.env.DEV ? '1x00000000000000000000AA' : '0x4AAAAAAHC7u-6KfeTAvYDb';
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const TIMEOUT = 30_000;

interface Turnstile {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global { interface Window { turnstile?: Turnstile } }

let loading: Promise<void> | undefined;
const load = () => (loading ??= new Promise<void>((resolve, reject) => {
  const script = document.createElement('script');
  script.src = SCRIPT;
  script.async = true;
  script.onload = () => resolve();
  script.onerror = () => { loading = undefined; script.remove(); reject(new Error('botCheck')); };
  document.head.append(script);
}));

export interface HumanCheck {
  /** Ett oanvänt bevis. Varje bevis gäller en gång, så anropa igen för nästa. Kastar om kontrollen inte går att göra. */
  token(): Promise<string>;
  remove(): void;
}

/** Ritar kontrollen i el. Oftast syns den bara en kort stund. */
export function humanCheck(el: HTMLElement, language: string): HumanCheck {
  let id: string | undefined;
  let removed = false;
  let unused: string | undefined;
  let waiting: { resolve(token: string): void; reject(e: Error): void }[] = [];
  const fail = () => { for (const w of waiting.splice(0)) w.reject(new Error('botCheck')); };

  const ready = load().then(() => {
    if (removed) return;
    id = window.turnstile!.render(el, {
      sitekey: SITEKEY, action: TURNSTILE_ACTION, language, theme: 'dark', size: 'flexible',
      callback: (token: string) => {
        const next = waiting.shift();
        if (!next) { unused = token; return; }
        next.resolve(token);
        if (waiting.length) window.turnstile!.reset(id!);
      },
      'expired-callback': () => { unused = undefined; },
      'error-callback': fail,
    });
  });

  return {
    async token() {
      await ready;
      if (id === undefined) throw new Error('botCheck');
      if (unused) {
        const token = unused;
        unused = undefined;
        window.turnstile!.reset(id); // förbereder nästa
        return token;
      }
      return new Promise<string>((resolve, reject) => {
        const entry = { resolve, reject };
        waiting.push(entry);
        setTimeout(() => {
          if (!waiting.includes(entry)) return;
          waiting = waiting.filter(w => w !== entry);
          reject(new Error('botCheck'));
        }, TIMEOUT);
      });
    },
    remove() {
      removed = true;
      fail();
      if (id !== undefined) window.turnstile?.remove(id);
      id = undefined;
    },
  };
}
