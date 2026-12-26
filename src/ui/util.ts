export const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
export const reducedMotion = () => motionQuery.matches;

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Seedad slump för illustrationer, så att kartan alltid ser likadan ut. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Kör fn(0..1) varje bildruta tills tiden gått. Hoppar direkt till slutet vid reducerad rörelse. */
export function tween(ms: number, fn: (t: number) => void): Promise<void> {
  if (reducedMotion()) {
    fn(1);
    return sleep(Math.min(ms, 120));
  }
  return new Promise(done => {
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / ms));
      fn(t);
      if (t < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });
}

export function fromHTML<T extends Element = HTMLElement>(html: string): T {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as T;
}

/** Byter innehåll men behåller tangentbordsfokus på elementet med samma data-key. */
export function setHTML(el: HTMLElement, html: string) {
  const active = document.activeElement as HTMLElement | null;
  const key = active && el.contains(active) ? active.dataset.key : undefined;
  el.innerHTML = html;
  if (key) el.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true });
}

/** Visar en notis en kort stund. html måste redan vara escapad. */
export function toast(container: HTMLElement, html: string, cls = '') {
  const el = fromHTML(`<div class="toast ${cls}">${html}</div>`);
  container.append(el);
  setTimeout(() => el.remove(), 3400);
}

export interface Modal { el: HTMLElement; close: () => void }

/** Dialog med fokusfälla (via <dialog>). onCancel körs vid Escape eller klick utanför. */
export function openModal(html: string, className: string, onCancel: () => void): Modal {
  const before = document.activeElement as HTMLElement | null;
  const el = document.createElement('dialog');
  el.className = `modal ${className}`;
  el.innerHTML = html;
  document.body.append(el);
  el.addEventListener('cancel', e => { e.preventDefault(); onCancel(); });
  el.addEventListener('click', e => { if (e.target === el) onCancel(); });
  el.showModal();
  return {
    el,
    close: () => { el.close(); el.remove(); before?.focus?.({ preventScroll: true }); },
  };
}
