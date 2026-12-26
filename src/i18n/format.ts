import type { CardOutcome, EventCardId, GoodId, NodeId, WorldEvent } from '../game/types';
import { NODES, isPort } from '../game/data';
import { lang, t, type Lang } from './index';
import type { Key } from './sv';

const NUMBER = {
  sv: new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 1 }),
  en: new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }),
};
export const num = (n: number) => NUMBER[lang].format(n);
export const percent = (n: number) => (lang === 'sv' ? `${num(n)} %` : `${num(n)}%`);

/** Belopp i spelet är miljoner kronor: "1 500 Mkr" eller "SEK 1,500m". */
export const money = (n: number) => t('money.m', { n: num(n) });
/** Jämna mål i miljarder: "8 mdkr" eller "SEK 8bn". */
export const billions = (n: number) => t('money.bn', { n: num(n / 1000) });

/** Genitiv. Svenska: "Klas" förblir "Klas", "Spelare 1" blir "Spelare 1:s". */
export const genitive = (name: string) =>
  lang === 'en' ? `${name}'s` : /[sxz]$/i.test(name) ? name : name + (/\d$/.test(name) ? ':s' : 's');

const DATE: Record<Lang, Intl.DateTimeFormat> = {
  sv: new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
  en: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
};
export const dateTime = (ms: number) => DATE[lang].format(ms);

export const goodName = (id: GoodId) => t(`good.${id}`);
const goodInText = (id: GoodId) => goodName(id).toLowerCase();
/** "1 last kaffe", "3 laster kaffe". */
export const load = (qty: number, good: GoodId) => t(qty === 1 ? 'load.one' : 'load.other', { qty, good: goodInText(good) });

export const worldEventName = (e: WorldEvent) => t(`world.${e.id}.name` as Key);
export const worldEventText = (e: WorldEvent) => t(`world.${e.id}.text` as Key);

export type JunctionId = 'gibraltar' | 'suez' | 'aden' | 'panama' | 'aland';
const JUNCTIONS: readonly string[] = ['gibraltar', 'suez', 'aden', 'panama', 'aland'] satisfies JunctionId[];
export const isJunction = (id: NodeId): id is JunctionId => JUNCTIONS.includes(id);

/** Namnet på en ruta: hamn, knutpunkt eller riskzon. null för namnlöst öppet hav. */
export function placeName(id: NodeId): string | null {
  if (isPort(id)) return t(`port.${id}`);
  if (isJunction(id)) return t(`junction.${id}`);
  const { zone } = NODES[id];
  return zone ? t(`zone.${zone}`) : null;
}

function outcomeText(o: CardOutcome): string {
  switch (o.kind) {
    case 'bonusMove': return t('outcome.bonusMove', { steps: o.steps });
    case 'lostCargo': return t('outcome.lostCargo', { load: load(1, o.good) });
    case 'gainedGood': return t('outcome.gainedGood', { load: load(1, o.good) });
    case 'lostCash':
    case 'gainedCash':
    case 'paid': return t(`outcome.${o.kind}`, { amount: money(o.amount) });
    case 'embargo': return t('outcome.embargo', { port: t(`port.${o.port}`), round: o.untilRound });
    case 'skipTurn':
    case 'blocked':
    case 'halveNext':
    case 'nothing': return t(`outcome.${o.kind}`);
  }
}
export const cardText = (card: EventCardId, outcome: CardOutcome) => `${t(`card.${card}.text`)} ${outcomeText(outcome)}`;
