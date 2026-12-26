// Seedad slump (mulberry32). Tillståndet är ett heltal i ett objekt, t.ex. GameState.rng.
export interface Rng { rng: number }

/** Flyttal i [0, 1). */
export function rand(r: Rng): number {
  r.rng = (r.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(r.rng ^ (r.rng >>> 15), 1 | r.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Heltal i [min, max]. */
export const randInt = (r: Rng, min: number, max: number) => min + Math.floor(rand(r) * (max - min + 1));

export const pick = <T>(r: Rng, items: T[]): T => items[randInt(r, 0, items.length - 1)];

/** n olika element. */
export function sample<T>(r: Rng, items: T[], n: number): T[] {
  const rest = [...items];
  return Array.from({ length: n }, () => rest.splice(randInt(r, 0, rest.length - 1), 1)[0]);
}
