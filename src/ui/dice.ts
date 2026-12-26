import { t } from '../i18n';
import { fromHTML, reducedMotion, sleep } from './util';

const PIPS: Record<number, number[]> = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
// Rotation som vänder respektive sida mot betraktaren.
const FACE: Record<number, [number, number]> = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };

export class Dice {
  readonly el = fromHTML(`<div class="dice" role="img"><div class="dice-hop"><div class="cube">${[1, 2, 3, 4, 5, 6]
    .map(n => `<div class="face f${n}">${PIPS[n].map(p => `<i style="grid-area:${Math.ceil(p / 3)}/${((p - 1) % 3) + 1}"></i>`).join('')}</div>`).join('')}</div></div></div>`);
  private cube = this.el.querySelector<HTMLElement>('.cube')!;
  private turns = 0;

  constructor(value: number) { this.show(value); }

  async roll(value: number) {
    this.turns += 2;
    this.el.classList.add('rolling');
    this.show(value);
    await sleep(reducedMotion() ? 100 : 1050);
    this.el.classList.remove('rolling');
  }

  /** Vänder tärningen till ett värde. */
  show(value: number) {
    const [x, y] = FACE[value];
    // Den yttre lutningen ligger först så att den blir likadan för alla sidor.
    this.cube.style.transform = `rotateX(-16deg) rotateY(20deg) rotateX(${x + this.turns * 360}deg) rotateY(${y + this.turns * 360}deg)`;
    this.el.setAttribute('aria-label', t('dice', { n: value }));
  }
}
