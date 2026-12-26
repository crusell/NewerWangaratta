import type { GameState, GoodId, NodeId, PortId, ZoneId } from '../game/types';
import { EVENT_CARDS, GOODS, HUB_PORT, MAP_H, MAP_W, NODES, PORTS, ROUTES, isPort, project } from '../game/data';
import { buyPrice, isEmbargoed, legalMoves, pathTo, sellPrice } from '../game/engine';
import { t } from '../i18n';
import { isJunction, money, num, placeName, type JunctionId } from '../i18n/format';
import { CHIP_H, CHIP_STEP, CHIP_W, CROWD_SCALE, DRAWN_H, POS, TAG, TAG_H, TAG_W, VIEWBOX, anchorage, between, hitRadius, markerScale, mooring, pathD, routeD, wrapX } from './geo';
import { ICE_PATH, LAKE_PATH, LAND_PATH, type Pt } from './world';
import { goodIcon, iconAt } from './icons';
import { shipArt } from './ship';
import { startSea } from './sea';
import { tween } from './util';

const STEP_MS = 270;

const STORM = '#7fb0ff', CANAL = '#ffb547', PIRATES = '#ff8a4c', WAR = '#ff5a5f', JAMMING = '#d58bff', ICE = '#c4ecff';
export const ZONE_COLOR: Record<ZoneId, string> = {
  atlanten: STORM, karibien: STORM, sydatlanten: STORM, indiska: STORM, stilla: STORM,
  panama: CANAL, suez: CANAL,
  guineabukten: PIRATES, adenviken: PIRATES, malacka: PIRATES,
  rodahavet: WAR, hormuz: WAR,
  bottenhavet: ICE,
  ostersjon: JAMMING, sydkinesiska: JAMMING, japanskahavet: JAMMING,
};

// Etiketter för knutpunkterna: [dx, dy, text-anchor].
const JUNCTION_LABEL: Partial<Record<JunctionId, [number, number, string]>> = { // Ålands hav visas bara i rutans tips
  gibraltar: [4, 26, 'start'], suez: [-20, 16, 'end'], aden: [-20, 10, 'end'], panama: [18, 22, 'start'],
};

// Etikett vid en ruta per riskzon, [ruta, dx, dy, text-anchor]. Kanalerna och Adenviken har redan sina knutpunkter.
const ZONE_LABEL: Partial<Record<ZoneId, [NodeId, number, number, string]>> = {
  ostersjon: ['goteborg~aland~0', 20, 24, 'start'], bottenhavet: ['aland~lulea~0', 18, 13, 'start'], karibien: ['panama~houston~0', 44, 26, 'start'], guineabukten: ['lagos~kapstaden~0', -44, 5, 'end'],
  rodahavet: ['suez~aden~0', -34, -30, 'end'], malacka: ['mumbai~singapore~1', -30, -32, 'end'], sydkinesiska: ['singapore~shanghai~0', 42, 6, 'start'], japanskahavet: ['losangeles~shanghai~4', 0, 54, 'middle'],
};

const hex = (r: number) => [0, 1, 2, 3, 4, 5].map(i => {
  const a = (i * Math.PI) / 3 + Math.PI / 6;
  return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
}).join('') + 'z';

function graticule(): string {
  let d = '', labels = '';
  for (let lon = -150; lon <= 150; lon += 30) {
    const [x] = project(lon, 0);
    d += `M${x} 0V${DRAWN_H}`;
    labels += `<text x="${x + 4}" y="14">${Math.abs(lon)}°${lon < 0 ? ` ${t('map.west')}` : lon > 0 ? ` ${t('map.east')}` : ''}</text>`;
  }
  for (let lat = 60; lat >= -75; lat -= 15) {
    const [, y] = project(0, lat);
    d += `M0 ${y}H${MAP_W}`;
    labels += `<text x="5" y="${y - 4}">${Math.abs(lat)}°${lat < 0 ? ` ${t('map.south')}` : lat > 0 ? ` ${t('map.north')}` : ''}</text>`;
  }
  return `<path d="${d}" stroke="#6fc6d8" opacity=".12" fill="none"/><g class="grid-label">${labels}</g>`;
}

const warningMarker = (color: string) => `
  <path d="M0-15 15 11H-15z" fill="#0a141d" stroke="#0a141d" stroke-width="8" stroke-linejoin="round"/>
  <path d="M0-15 15 11H-15z" fill="${color}" fill-opacity=".25" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M0-6V3" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cy="7.5" r="1.8" fill="#fff"/>`;

const closedMarker = `
  <circle r="26" fill="#ff3b3b" opacity=".16"/><circle r="19" fill="#1c0b0e" stroke="#ff4b45" stroke-width="5"/><path d="M-11-4h22v8h-22z" fill="#fff"/>`;

function staticLayer(state: GameState): string {
  const { closed } = state.scenario;
  const lanes = ROUTES.map(r => {
    const d = routeD(r);
    return closed.includes(r.a) || closed.includes(r.b)
      ? `<path d="${d}" stroke="#ff4b45" stroke-width="2" stroke-dasharray="3 9" opacity=".5"/>`
      : `<path d="${d}" stroke="#39c6dc" stroke-width="8" opacity=".10"/><path d="${d}" stroke="#7fe9f5" stroke-width="1.8" opacity=".62"/>`;
  }).join('');
  const nodes = Object.values(NODES);
  const zones = nodes.filter(n => n.zone && !closed.includes(n.id)).map(n =>
    `<g color="${ZONE_COLOR[n.zone!]}" transform="translate(${POS[n.id]})"><circle r="${38 * markerScale(n.id)}" fill="url(#hatch-${ZONE_COLOR[n.zone!].slice(1)})" opacity=".5"/><circle r="${38 * markerScale(n.id)}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="5 5" opacity=".6"/></g>`).join('');
  const zoneLabels = (Object.keys(ZONE_LABEL) as ZoneId[]).map(z => {
    const [id, dx, dy, anchor] = ZONE_LABEL[z]!, [x, y] = POS[id];
    return `<text class="zone-label" x="${x + dx}" y="${y + dy}" text-anchor="${anchor}" fill="${ZONE_COLOR[z]}">${t(`zone.${z}`)}</text>`;
  }).join('');
  const markers = nodes.filter(n => n.kind !== 'port').map(n => {
    const label = isJunction(n.id) && JUNCTION_LABEL[n.id];
    const isClosed = closed.includes(n.id);
    const body = isClosed ? closedMarker : n.zone ? warningMarker(ZONE_COLOR[n.zone])
      : '<path d="M0-9 9 0 0 9-9 0z" fill="#0a1a26" stroke="#8eeef8" stroke-width="2.4"/><circle r="2.4" fill="#8eeef8"/>';
    return `<g transform="translate(${POS[n.id]})"><g transform="scale(${markerScale(n.id)})">${body}</g>${label
      ? `<text class="junction" x="${label[0]}" y="${label[1]}" text-anchor="${label[2]}">${placeName(n.id)}${isClosed ? `<tspan class="closed"> ${t('map.closed')}</tspan>` : ''}</text>` : ''}</g>`;
  }).join('');
  const pins = PORTS.map(p => `<g transform="translate(${POS[p.id]}) scale(${markerScale(p.id)})"><circle r="22" fill="url(#beacon)"/><circle r="10" fill="#06131d" stroke="#fff" stroke-width="2.5"/><circle r="5" fill="${p.id === HUB_PORT ? '#ffb547' : '#5fe3e8'}"/></g>`).join('');
  const oceans = ([['atlanten', 575, 395], ['sydatlanten', 742, 772], ['stilla', 150, 505], ['indiska', 1165, 690], ['stilla', 1500, 420]] as const)
    .map(([zone, x, y]) => `<text x="${x}" y="${y}">${t(`zone.${zone}`)}</text>`).join('');
  return `<svg class="map-layer" viewBox="${VIEWBOX}" aria-hidden="true"><defs>
      <linearGradient id="land" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a7c90"/><stop offset=".5" stop-color="#456677"/><stop offset="1" stop-color="#385868"/></linearGradient>
      <pattern id="hexes" width="10.39" height="18" patternUnits="userSpaceOnUse"><path d="${hex(3.9)}" transform="translate(0 0)" fill="#9fd4e2"/><path d="${hex(3.9)}" transform="translate(10.39 0)" fill="#9fd4e2"/><path d="${hex(3.9)}" transform="translate(5.2 9)" fill="#9fd4e2"/><path d="${hex(3.9)}" transform="translate(0 18)" fill="#9fd4e2"/><path d="${hex(3.9)}" transform="translate(10.39 18)" fill="#9fd4e2"/></pattern>
      ${[...new Set(Object.values(ZONE_COLOR))].map(c => `<pattern id="hatch-${c.slice(1)}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0v8" stroke="${c}" stroke-width="3.5"/></pattern>`).join('')}
      <radialGradient id="beacon"><stop offset="0" stop-color="#5fe3e8" stop-opacity=".8"/><stop offset="1" stop-color="#5fe3e8" stop-opacity="0"/></radialGradient>
      <radialGradient id="ice-fade" gradientUnits="userSpaceOnUse" cx="${POS['aland~lulea~0'][0]}" cy="${POS['aland~lulea~0'][1] - 20}" r="72"><stop offset=".45" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
      <mask id="ice-mask"><path d="${ICE_PATH}" fill="url(#ice-fade)"/></mask>
      <pattern id="ice" width="34" height="30" patternUnits="userSpaceOnUse"><rect width="34" height="30" fill="#12384c"/><path d="M1 2 13 1 16 9 7 14 0 10zM16 1 32 2 30 11 19 10zM8 16 18 12 26 18 19 28 9 26zM29 14 34 13V27L25 28 22 25zM0 14 5 17 6 28 0 29z" fill="#d9f2fb" stroke="#fff" stroke-width=".6"/></pattern>
      <filter id="blur8" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="7"/></filter>
      <clipPath id="land-clip"><path d="${LAND_PATH}"/></clipPath>
      <mask id="relief"><rect width="${MAP_W}" height="${DRAWN_H}" fill="#000"/><path d="${LAND_PATH}" fill="#fff"/></mask>
      <filter id="terrain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".011 .017" numOctaves="5" seed="11"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.4 0 0 0 0" result="h"/><feDiffuseLighting surfaceScale="16" lighting-color="#fff"><feDistantLight azimuth="235" elevation="48"/></feDiffuseLighting></filter>
    </defs>
    ${graticule()}<g class="ocean">${oceans}</g>
    <path d="${LAND_PATH}" fill="none" stroke="#38d0df" stroke-width="7" opacity=".5" filter="url(#blur8)"/>
    <g mask="url(#ice-mask)" opacity=".5"><path d="${ICE_PATH}" fill="url(#ice)"/></g>
    <path d="${LAND_PATH}" fill="#071019" transform="translate(0 4)" opacity=".7"/>
    <path d="${LAND_PATH}" fill="url(#land)"/>
    <g mask="url(#relief)" style="mix-blend-mode:multiply" opacity=".8"><rect width="${MAP_W}" height="${DRAWN_H}" filter="url(#terrain)"/></g>
    <path d="${LAND_PATH}" fill="url(#hexes)" opacity=".1"/>
    <path d="${LAND_PATH}" fill="none" stroke="#04101a" stroke-width="9" opacity=".32" clip-path="url(#land-clip)"/>
    <path d="${LAKE_PATH}" fill="#0b2c3d" stroke="#4fb9c9" stroke-width=".8" stroke-opacity=".6"/>
    <path d="${LAND_PATH}" fill="none" stroke="#8be9f0" stroke-width="1.3" opacity=".85"/>
    ${zones}<g fill="none">${lanes}</g>${pins}${markers}${zoneLabels}</svg>`;
}

/** Namnskylt med vad hamnen säljer (vänster) och söker (höger). */
function portTag(state: GameState, id: PortId): string {
  const [x, y] = TAG[id], [px, py] = POS[id];
  const { produces, demands } = state.scenario.markets[id];
  const embargo = isEmbargoed(state, id);
  const edge = Math.min(Math.max(px, x), x + TAG_W), top = Math.min(Math.max(py, y), y + TAG_H);
  const second = embargo
    ? `<text class="embargo-text" x="9" y="47">${t('map.embargo', { round: state.embargo!.untilRound })}</text>`
    : id === HUB_PORT
      ? `<text class="hub-text" x="10" y="46">${t('map.hub')}</text>`
      : `${produces.map((g, i) => iconAt(g, 21 + i * 28, 41, 27)).join('')}<path d="M68 30v22" stroke="#4d7a8f"/><path d="M74 45l4.5-8 4.5 8z" fill="#ffb547"/>${demands.map((g, i) => iconAt(g, 99 + i * 28, 41, 27)).join('')}`;
  const chips = state.contracts.filter(c => c.to === id).map((c, i) =>
    `<g class="contract-chip" transform="translate(${x} ${y + TAG_H + 4 + i * CHIP_STEP})"><rect width="${CHIP_W}" height="${CHIP_H}" rx="13"/>${iconAt(c.good, 15, 13, 21)}<text x="29" y="18">+${num(c.reward)}</text></g>`).join('');
  return `<g class="port-tag ${embargo ? 'embargoed' : ''}" data-info="${id}">
    <path d="M${px} ${py}L${edge} ${top}" stroke="${embargo ? '#ff4b45' : '#7fdbe6'}" stroke-width="1.6"/>
    <g transform="translate(${x} ${y})"><rect class="tag-bg" width="${TAG_W}" height="${TAG_H}" rx="6"/><text class="port-name" x="10" y="21">${t(`port.${id}`)}</text>${second}</g>${chips}
    ${embargo ? `<g class="embargo-ring" transform="translate(${px} ${py})"><circle r="19"/><path d="M-13-13 13 13"/></g>` : ''}</g>`;
}

interface MapShip { g: SVGGElement; face: SVGGElement; ghost: SVGUseElement; body: SVGGElement; look: string; pos: Pt; scale: number }

export class MapView {
  readonly el = document.createElement('div');
  private inner: HTMLElement;
  private svg: SVGSVGElement;
  private tip: HTMLElement;
  private ships = new Map<number, MapShip>();
  private targets = new Set<NodeId>();
  private stopSea: () => void;

  constructor(private state: GameState, private onPick: (to: NodeId) => void) {
    this.el.className = 'map';
    this.el.innerHTML = `<div class="map-inner"><canvas class="map-layer sea"></canvas>${staticLayer(state)}<canvas class="map-layer traffic"></canvas>
      <svg class="map-layer map-live" viewBox="${VIEWBOX}" role="group" aria-label="${t('map.label')}">
        <g>${Object.values(NODES).map(n => `<circle class="spot" data-info="${n.id}" cx="${POS[n.id][0]}" cy="${POS[n.id][1]}" r="${Math.min(24, hitRadius(n.id))}"/>`).join('')}</g>
        <g class="tags"></g><path class="preview"/><g class="targets"></g><g class="ships"></g>
      </svg><div class="map-tip" hidden></div></div>`;
    this.inner = this.el.querySelector('.map-inner')!;
    this.svg = this.el.querySelector('.map-live')!;
    this.tip = this.el.querySelector('.map-tip')!;
    const [sea, traffic] = this.el.querySelectorAll('canvas');
    this.stopSea = startSea(sea, traffic, state.scenario.closed);

    const layer = this.svg.querySelector('.ships')!;
    for (const p of state.players) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', 'ship');
      g.innerHTML = `<use class="ghost" href="#ship-${p.id}"/><g id="ship-${p.id}"><g class="ais" stroke="${p.color}"><circle r="40"/><circle r="40"/></g>
        <g class="ship-face"><path class="wake" d="M-40 4C-70 0-92-2-116-6M-40 6C-72 8-94 10-118 14"/><g class="ship-bob" style="animation-delay:${p.id * -0.9}s"></g></g></g>`;
      layer.append(g);
      this.ships.set(p.id, {
        g, face: g.querySelector('.ship-face')!, ghost: g.querySelector('.ghost')!, body: g.querySelector('.ship-bob')!, look: '', pos: [0, 0], scale: 1,
      });
    }
    for (const [id, { at, scale }] of this.layout(state)) { this.ships.get(id)!.scale = scale; this.place(id, ...at); }

    this.svg.addEventListener('click', e => {
      const node = this.nodeOf(e);
      if (node && this.targets.has(node)) {
        this.hideTip();
        this.onPick(node);
      } else if (node) this.showTip(node);
      else this.hideTip();
    });
    this.svg.addEventListener('keydown', e => {
      const node = this.nodeOf(e);
      if (node && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this.hideTip(); this.onPick(node); }
    });
    const enter = (e: Event) => {
      const node = this.nodeOf(e);
      this.preview(node && this.targets.has(node) ? node : null);
      if (e instanceof PointerEvent && e.pointerType === 'touch') return;
      if (node) this.showTip(node);
      else this.hideTip();
    };
    this.svg.addEventListener('pointerover', enter);
    this.svg.addEventListener('focusin', enter);
    this.el.addEventListener('pointerleave', () => { this.preview(null); this.hideTip(); });
  }

  destroy() { this.stopSea(); }

  private nodeOf(e: Event): NodeId | null {
    const el = (e.target as Element).closest<SVGElement>('[data-node],[data-info]');
    return el ? el.dataset.node ?? el.dataset.info! : null;
  }

  /** Placerar fartyget; nära kartkanten syns en kopia på andra sidan. */
  private place(id: number, rawX: number, y: number) {
    const ship = this.ships.get(id)!, x = wrapX(rawX);
    ship.pos = [x, y];
    ship.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${ship.scale})`);
    const side = x < 90 ? 1 : x > MAP_W - 90 ? -1 : 0;
    ship.ghost.style.display = side ? '' : 'none';
    if (side) ship.ghost.setAttribute('x', String((side * MAP_W) / ship.scale));
  }

  private layout(state: GameState): Map<number, { at: Pt; scale: number }> {
    const out = new Map<number, { at: Pt; scale: number }>();
    for (const node of new Set(state.players.map(p => p.position))) {
      const group = state.players.filter(p => p.position === node);
      group.forEach((p, i) => out.set(p.id, { at: mooring(node, i, group.length), scale: group.length > 1 ? CROWD_SCALE : 1 }));
    }
    return out;
  }

  render(state: GameState, interactive: boolean) {
    this.state = state;
    const goals = this.layout(state);
    const from = new Map([...this.ships].map(([id, s]) => [id, { pos: s.pos, scale: s.scale }]));
    if ([...goals].some(([id, g]) => { const f = from.get(id)!; return Math.hypot(g.at[0] - f.pos[0], g.at[1] - f.pos[1]) > 1 || g.scale !== f.scale; }))
      void tween(280, t => {
        if (this.state !== state) return;
        const e = t * (2 - t);
        for (const [id, g] of goals) {
          const f = from.get(id)!;
          this.ships.get(id)!.scale = f.scale + (g.scale - f.scale) * e;
          this.place(id, f.pos[0] + (g.at[0] - f.pos[0]) * e, f.pos[1] + (g.at[1] - f.pos[1]) * e);
        }
      });
    state.players.forEach((p, i) => {
      const ship = this.ships.get(p.id)!;
      ship.g.classList.toggle('current', state.phase !== 'over' && i === state.current);
      const look = `${p.holdSize}:${p.cargo}`;
      if (look !== ship.look) { ship.look = look; ship.body.innerHTML = shipArt(p); }
    });

    const moves = interactive ? legalMoves(state) : [];
    this.targets = new Set(moves);
    this.preview(null);
    this.svg.querySelector('.targets')!.innerHTML = moves.map(id => {
      const n = NODES[id], steps = pathTo(state, id).length - 1, r = Math.min(21, hitRadius(id));
      const what = n.zone ? t('map.riskzone', { zone: placeName(id)! }) : placeName(id) ?? t('map.sea');
      return `<g class="target ${n.kind}" data-node="${id}" role="button" tabindex="0" aria-label="${t('map.sailTo', { place: what, steps })}" transform="translate(${POS[id]})">
        <circle r="${hitRadius(id).toFixed(0)}" fill="transparent"/><circle class="pulse" r="${r}"/><circle class="halo" r="${r}"/></g>`;
    }).join('');
    this.svg.querySelector('.tags')!.innerHTML = PORTS.map(p => portTag(state, p.id)).join('');
  }

  private preview(to: NodeId | null) {
    this.svg.querySelector('.preview')!.setAttribute('d', to ? pathD(pathTo(this.state, to)) : '');
  }

  private tipBody(id: NodeId): string {
    const n = NODES[id], s = this.state, title = placeName(id) ?? t('map.sea');
    const steps = this.targets.has(id) ? `<span class="tip-steps">${t('turn.steps', { steps: pathTo(s, id).length - 1 })}</span>` : '';
    if (isPort(id)) {
      const row = (g: GoodId, price: number, hot = false) => `<span class="tip-good ${hot ? 'hot' : ''}">${goodIcon(g)}${num(price)}</span>`;
      const { demands } = s.scenario.markets[id];
      const list = (price: (g: GoodId) => number | null) => GOODS.flatMap(g => {
        const v = price(g.id);
        return v === null ? [] : [row(g.id, v, demands.includes(g.id))];
      }).join('');
      const sells = list(g => buyPrice(s, id, g));
      return `<b>${title}</b>${steps}${isEmbargoed(s, id)
        ? `<p>${t('map.tipEmbargo', { round: s.embargo!.untilRound })}</p>`
        : `${sells && `<div><i>${t('map.sells')}</i>${sells}</div>`}<div><i>${t('map.buys')}</i>${list(g => sellPrice(s, id, g))}</div>`}`;
    }
    if (s.scenario.closed.includes(id)) return `<b>${title}</b><p>${t('map.tipClosed')}</p>`;
    if (!n.zone) return `<b>${title}</b>${steps}<p>${t('map.tipSafe')}</p>`;
    const risks = EVENT_CARDS.filter(c => c.zones?.includes(n.zone!)).map(c => t(`card.${c.id}.name`)).join(', ');
    return `<b style="color:${ZONE_COLOR[n.zone]}">${t(`zone.${n.zone}`)}</b>${steps}<p>${t('map.tipRisk')}${risks ? ` ${t('map.tipCommon', { cards: risks })}` : ''}</p>`;
  }

  private showTip(id: NodeId) {
    const [x, y] = POS[id];
    this.tip.innerHTML = this.tipBody(id);
    this.tip.style.left = `${Math.min(86, Math.max(14, (x / MAP_W) * 100))}%`;
    this.tip.style.top = `${(y / MAP_H) * 100}%`;
    this.tip.classList.toggle('below', y < MAP_H / 2);
    this.tip.hidden = false;
  }
  private hideTip() { this.tip.hidden = true; }

  /** Rullar kartan så att noden syns (när kartan är bredare än skärmen). */
  center(node: NodeId, smooth = true) {
    const [x, y] = anchorage(node);
    this.el.scrollTo({
      left: (x / MAP_W) * this.inner.clientWidth - this.el.clientWidth / 2,
      top: (y / MAP_H) * this.inner.clientHeight - this.el.clientHeight / 2,
      behavior: smooth ? 'smooth' : 'instant',
    });
  }

  async animateMove(player: number, path: NodeId[]) {
    const ship = this.ships.get(player)!;
    this.svg.querySelector('.ships')!.append(ship.g);
    this.svg.querySelector('.targets')!.innerHTML = '';
    this.targets.clear();
    this.preview(null);
    this.hideTip();
    ship.g.classList.add('sailing');
    const legs = path.length - 1;
    const start = anchorage(path[0]);
    const off: Pt = [ship.pos[0] - start[0], ship.pos[1] - start[1]];
    let leg = -1;
    await tween(STEP_MS * legs + 250, t => {
      const ease = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2;
      const s = (t * 0.6 + ease * 0.4) * legs, i = Math.min(legs - 1, Math.floor(s));
      const [x, y] = between(path[i], path[i + 1], s - i);
      const fade = Math.max(0, 1 - s), before = ship.pos[0];
      this.place(player, x + off[0] * fade, y + off[1] * fade);
      const dx = ship.pos[0] - before;
      if (Math.abs(dx) > 0.3 && Math.abs(dx) < MAP_W / 2) ship.face.style.transform = `scaleX(${dx < 0 ? -1 : 1})`;
      if (i !== leg) { leg = i; this.center(path[i + 1]); }
    });
    ship.g.classList.remove('sailing');
  }

  /** Belopp som svävar upp från fartyget. */
  floatCash(player: number, amount: number) {
    const [x, y] = this.ships.get(player)!.pos;
    const el = document.createElement('span');
    el.className = `float-cash ${amount < 0 ? 'neg' : 'pos'}`;
    el.textContent = `${amount > 0 ? '+' : '−'}${money(Math.abs(amount))}`;
    el.style.left = `${(x / MAP_W) * 100}%`;
    el.style.top = `${(y / MAP_H) * 100}%`;
    el.addEventListener('animationend', () => el.remove());
    this.inner.append(el);
  }
}
