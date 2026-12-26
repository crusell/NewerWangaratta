import { seeded } from './util';

const HULL = '#b8322f';

/** Stor containerjätte i profil, fören åt höger. Origo i vattenlinjen midskepps, ca 1060 bred. */
function giant(): string {
  const rnd = seeded(41);
  const colors = ['#c9523c', '#2f6fd0', '#d9a52b', '#1fa89c', '#e6ecef', '#7a4a9c', '#46606f', '#c9523c', '#2f6fd0'];
  const heights = [5, 6, 7, 7, 8, 8, 8, 8, 8, 7, 7, 7, 6, 5];
  let boxes = '';
  heights.forEach((h, i) => {
    const x = -330 + i * 55 + (i > 1 ? 58 : 0);
    for (let k = 0; k < h; k++) {
      const y = -92 - k * 19, c = colors[Math.floor(rnd() * colors.length)];
      boxes += `<path d="M${x} ${y}h51v18h-51z" fill="${c}"/><path d="M${x} ${y}h51v3h-51z" fill="#fff" opacity=".22"/><path d="M${x + 5} ${y + 4}v12m6-12v12m6-12v12m6-12v12m6-12v12m6-12v12m6-12v12m6-12v12" stroke="#000" stroke-width="1.6" opacity=".2"/><path d="M${x + 40} ${y}h11v18h-11z" fill="#000" opacity=".12"/>`;
    }
    boxes += `<path d="M${x - 2.5} -74v${-h * 19 - 6}" stroke="#1a232c" stroke-width="2.5"/>`;
  });
  const windows = [0, 1, 2, 3, 4, 5, 6].map(r => `<path d="M-214 ${-116 - r * 20}h38" stroke="#ffdf93" stroke-width="6" stroke-dasharray="5 4.4" opacity=".9"/>`).join('');
  return `<g>
    <path d="M-428-74h70v-70h-70z" fill="#dfe7ea"/><path d="M-414-144h38v-74h-38z" fill="${HULL}"/><path d="M-414-196h38v13h-38z" fill="#fff"/><path d="M-414-226h38v12h-38z" fill="#14191f"/>
    ${boxes}
    <path d="M-222-74h54v-206h-54z" fill="#f1f5f6"/><path d="M-182-74h14v-206h-14z" fill="#b9c8cf"/>${windows}
    <path d="M-240-280h90v-24h-90z" fill="#fff"/><path d="M-236-297h82v11h-82z" fill="#113c50"/><path d="M-236-297h30l-8 11h-22z" fill="#ffc97a" opacity=".8"/><path d="M-196-304v-44M-214-332h36M-206-318h20" stroke="#e5edf0" stroke-width="4"/><circle class="blink" cx="-196" cy="-350" r="5" fill="#ff5a4f"/>
    <path d="M-520-86H448l84-34-38 96c-6 18-2 34-12 46H-486c-20-20-34-60-34-108z" fill="${HULL}"/>
    <path d="M-520-86H448l84-34-8 20-74 32H-518z" fill="#fff" opacity=".14"/><path d="M-514-22H492c-4 14-2 34-10 44H-486c-16-14-24-28-28-44z" fill="#571a1e"/><path d="M-514-25H493" stroke="#fff" stroke-width="4"/>
    <path d="M-520-86H448l84-34-38 96c-6 18-2 34-12 46H-486c-20-20-34-60-34-108z" fill="url(#hull-shade)"/>
    <text x="-60" y="-38" font-size="46" font-weight="800" letter-spacing="14" text-anchor="middle" fill="#fff">SJU HAV</text>
    <path d="M462-84h12v18h-12z" fill="#2a1013"/><path d="M468-66v26M460-44c2 8 14 8 16 0" stroke="#2a1013" stroke-width="4" fill="none"/>
    <path d="M440-92l78-32" stroke="#fff" stroke-width="3"/><path d="M486-112v-40" stroke="#e5edf0" stroke-width="4"/><circle cx="486" cy="-154" r="4" fill="#fff3c4"/>
  </g>`;
}

const crane = (x: number, y: number, s: number, up: boolean) => `<g transform="translate(${x} ${y}) scale(${s})" stroke="#142434" fill="none">
  <path d="M-34 0v-190M34 0v-190M-34-60h68M-34-60l68-70M34-60l-68-70M-34-130h68" stroke-width="9"/><path d="M0-190v-70" stroke-width="9"/>
  ${up ? '<path d="M34-190 150-330M-90-190h124" stroke-width="10"/><path d="M0-260l118-34M0-260l-86 70" stroke-width="3"/>' : '<path d="M-100-190h330" stroke-width="10"/><path d="M0-260l150 70M0-260l-90 70M0-260l220 70" stroke-width="3"/><path d="M150-188v60" stroke-width="3"/><path d="M130-128h40v18h-40z" fill="#142434"/>'}
  <circle class="blink" cy="-264" r="5" fill="#ff5a4f" stroke="none"/></g>`;

const wave = (y: number, amp: number, len: number, fill: string, cls: string) => {
  let d = `M${-len * 2} ${y}`;
  for (let x = -len * 2; x < 1800; x += len) d += `q${len / 4} ${-amp} ${len / 2} 0t${len / 2} 0`;
  return `<path class="${cls}" d="${d}V920H${-len * 2}z" fill="${fill}"/>`;
};

export function heroArt(): string {
  const rnd = seeded(9);
  const skyline = Array.from({ length: 34 }, (_, i) => {
    const w = 22 + rnd() * 34, h = 24 + rnd() * 90 * (0.4 + Math.sin(i / 5) ** 2), x = i * 49 - 20;
    const lights = Array.from({ length: 5 }, () => `<path d="M${(x + 4 + rnd() * (w - 10)).toFixed(0)} ${(560 - rnd() * (h - 8) - 6).toFixed(0)}h4v4h-4z" fill="#ffd98a" opacity=".7"/>`).join('');
    return `<path d="M${x} 566v-${h.toFixed(0)}h${w.toFixed(0)}v${h.toFixed(0)}z" fill="#3a3f63"/>${lights}`;
  }).join('');
  const stars = Array.from({ length: 60 }, () => `<circle cx="${(rnd() * 1600).toFixed(0)}" cy="${(rnd() * 230).toFixed(0)}" r="${(0.6 + rnd() * 1.3).toFixed(1)}" fill="#fff" opacity="${(0.2 + rnd() * 0.6).toFixed(2)}"/>`).join('');
  const glints = Array.from({ length: 26 }, (_, i) => {
    const y = 574 + i * 9, w = 30 + rnd() * (60 + i * 9);
    return `<path d="M${(470 - w / 2 + (rnd() - 0.5) * 60).toFixed(0)} ${y}h${w.toFixed(0)}" stroke="#ffd08a" stroke-width="${(2 + i * 0.16).toFixed(1)}" opacity="${(0.75 - i * 0.022).toFixed(2)}" stroke-linecap="round"/>`;
  }).join('');
  return `<svg class="hero-art" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>
      <linearGradient id="h-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#071528"/><stop offset=".34" stop-color="#1b2c55"/><stop offset=".62" stop-color="#7a4468"/><stop offset=".85" stop-color="#e67a51"/><stop offset="1" stop-color="#ffc474"/></linearGradient>
      <linearGradient id="h-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b06a5c"/><stop offset=".25" stop-color="#37486a"/><stop offset="1" stop-color="#071826"/></linearGradient>
      <radialGradient id="h-sun"><stop offset="0" stop-color="#fff2c2"/><stop offset=".2" stop-color="#ffd58a" stop-opacity=".9"/><stop offset="1" stop-color="#ff9a5a" stop-opacity="0"/></radialGradient>
      <linearGradient id="hull-shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffb070" stop-opacity=".3"/><stop offset=".5" stop-color="#000" stop-opacity=".05"/><stop offset="1" stop-color="#02060c" stop-opacity=".45"/></linearGradient>
    </defs>
    <rect width="1600" height="570" fill="url(#h-sky)"/>${stars}
    <circle cx="470" cy="548" r="330" fill="url(#h-sun)"/><circle cx="470" cy="548" r="62" fill="#fff0bd"/>
    <g fill="#f29a72" opacity=".4"><path d="M90 390c60-22 120-14 170-6 60-16 130-4 170 10-90 12-240 14-340-4zM700 330c90-24 170-12 250-4 80-18 170-2 230 12-130 16-340 18-480-8zM980 440c80-16 160-8 220 0-60 12-150 14-220 0z"/></g>
    ${skyline}${crane(1010, 566, 0.72, false)}${crane(1200, 566, 0.82, true)}${crane(1400, 566, 0.9, false)}${crane(90, 566, 0.6, true)}
    <rect y="564" width="1600" height="336" fill="url(#h-sea)"/>${glints}
    ${wave(650, 9, 220, '#2a3c5c', 'w1')}
    <g class="hero-ship"><g transform="translate(510 738) scale(.86)">${giant()}</g></g>
    <path d="M1040 736c40-26 70-20 100 6 40-14 80 2 110 14H960z" fill="#dff3f6" opacity=".55"/>
    ${wave(744, 13, 260, '#1a3450', 'w2')}${wave(800, 17, 340, '#0f263b', 'w3')}${wave(856, 18, 420, '#081a29', 'w2')}
    <g fill="none" stroke="#101a2c" stroke-width="4" stroke-linecap="round"><path d="M770 250q16-14 26 2 12-16 28-2M860 210q12-10 20 2 9-12 21-2M700 200q10-8 16 2 7-10 17-2"/></g></svg>`;
}
