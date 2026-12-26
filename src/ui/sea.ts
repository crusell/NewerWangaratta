import { MAP_H, MAP_W, ROUTES } from '../game/data';
import type { NodeId } from '../game/types';
import { LAND_PATH } from './world';
import { DRAWN_H, routePoint, wrapX } from './geo';
import { motionQuery, reducedMotion, seeded } from './util';

// Havet: WebGL-shader ovanpå en grundhetskarta (0 = djuphav, 1 = kust).
const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uT; uniform sampler2D uShore;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<3;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
float swell(vec2 p){ return fbm(p*vec2(1.6,3.4)+vec2(uT*.07,uT*.11))+.3*noise(p*vec2(5.,11.)-vec2(uT*.25,uT*.15)); }
void main(){
  // uv: hela bredden är 1 och kartans höjd är 1; söder om kartan fortsätter y över 1.
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
  vec2 uv=px/uRes.x*vec2(1.,${(MAP_W / MAP_H).toFixed(3)});
  vec2 p=uv*vec2(16.,10.);
  float s=texture2D(uShore,uv*vec2(1.,${(MAP_H / DRAWN_H).toFixed(4)})).r;
  float floorN=fbm(p*.45+3.);
  vec3 col=mix(vec3(.012,.040,.075),vec3(.022,.092,.150),smoothstep(.2,.75,floorN));
  col=mix(col,vec3(.030,.180,.250),smoothstep(.02,.55,s));
  col=mix(col,vec3(.060,.330,.390),smoothstep(.5,1.,s)*.8);
  float e=.05,h=swell(p);
  vec2 n=vec2(swell(p+vec2(e,0.))-h,swell(p+vec2(0.,e))-h)/e;
  float light=dot(n,normalize(vec2(-.5,-.85)));
  col*=1.+light*.13;
  col+=vec3(.25,.65,.78)*smoothstep(.8,2.2,light)*.10;
  float iso=abs(fract((floorN+s*.8)*9.)-.5);
  col+=vec3(.10,.42,.50)*(1.-smoothstep(0.,.06,iso))*.16;
  col+=vec3(.20,.75,.80)*(1.-smoothstep(0.,.02,abs(s-.22)))*.22;
  // Radarsvep över Indiska oceanen.
  vec2 d=p-vec2(11.2,6.6); float r=length(d);
  float ang=fract((atan(d.y,d.x)-uT*.55)/6.28318);
  col+=vec3(.10,.75,.72)*pow(ang,9.)*(1.-smoothstep(1.5,4.6,r))*.20;
  col+=vec3(.12,.55,.60)*(1.-smoothstep(0.,.02,abs(fract(r/1.5)-.5)/1.5))*step(r,4.6)*.10;
  vec2 v=px/uRes-.5; col*=1.1-dot(v,v)*1.1;
  gl_FragColor=vec4(col,1.);
}`;

function shoreMap(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 1024 * DRAWN_H / MAP_W;
  const ctx = c.getContext('2d')!;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.scale(c.width / MAP_W, c.height / DRAWN_H);
  ctx.lineJoin = 'round';
  const land = new Path2D(LAND_PATH);
  // Koncentriska streck, bredast först, blir ett mjukt avståndsfält (ctx.filter saknas i Safari).
  for (let w = 96; w >= 3; w -= 3) {
    const v = Math.round(255 * (1 - w / 99) ** 1.3);
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.lineWidth = w;
    ctx.stroke(land);
  }
  ctx.fillStyle = '#fff';
  ctx.fill(land);
  return c;
}

let shore: HTMLCanvasElement | undefined; // beror bara på konstanter, så den ritas en gång

/** Bygger shadern; null om WebGL saknas. */
function seaRenderer(canvas: HTMLCanvasElement): { draw: (sec: number) => void; free: () => void } | null {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }'],
    [gl.FRAGMENT_SHADER, FRAG],
  ] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    gl.attachShader(program, sh);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('Havsshadern kunde inte länkas', gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, shore ??= shoreMap());
  for (const [k, v] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const uRes = gl.getUniformLocation(program, 'uRes'), uT = gl.getUniformLocation(program, 'uT');
  return {
    draw: sec => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uT, sec);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    free: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

/** Bakgrundstrafik: ljuspunkter med svans som glider längs de öppna farlederna. */
function trafficRenderer(canvas: HTMLCanvasElement, closed: NodeId[]): (sec: number) => void {
  const ctx = canvas.getContext('2d')!;
  const rnd = seeded(77);
  const dots = ROUTES.filter(r => !closed.includes(r.a) && !closed.includes(r.b)).flatMap(route => {
    const legs = route.nodes.length + 1;
    return Array.from({ length: legs }, () => ({ route, tail: 0.05 / legs, phase: rnd(), speed: (0.05 + rnd() * 0.04) / legs, out: rnd() < 0.5, warm: rnd() < 0.25 }));
  });
  return sec => {
    const k = canvas.width / MAP_W;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, MAP_W, MAP_H);
    for (const d of dots) {
      const t = (d.phase + sec * d.speed) % 1;
      for (let i = 0; i < 6 && t - i * d.tail > 0; i++) {
        const u = t - i * d.tail;
        const [x, y] = routePoint(d.route, d.out ? u : 1 - u);
        ctx.fillStyle = `rgba(${d.warm ? '255,190,95' : '125,235,245'},${0.8 - i * 0.14})`;
        ctx.beginPath();
        ctx.arc(wrapX(x), y, 2.3 - i * 0.28, 0, 7);
        ctx.fill();
      }
    }
  };
}

/** Startar hav och trafik. Returnerar en stoppfunktion. Utan WebGL syns CSS-bakgrunden. */
export function startSea(sea: HTMLCanvasElement, traffic: HTMLCanvasElement, closed: NodeId[]): () => void {
  const water = seaRenderer(sea);
  if (!water) sea.hidden = true;
  const boats = trafficRenderer(traffic, closed);
  const draw = (ms: number) => { water?.draw(ms / 1000); boats(ms / 1000); };

  const maxScale = matchMedia('(pointer: coarse)').matches ? 0.75 : 1;
  const resize = new ResizeObserver(() => {
    const w = Math.max(1, traffic.clientWidth), h = Math.max(1, traffic.clientHeight);
    // Havet är mjukt och klarar lägre upplösning; taket håller GPU-lasten nere.
    const seaScale = Math.min(devicePixelRatio, maxScale, 1300 / w), boatScale = Math.min(devicePixelRatio, 2);
    sea.width = Math.round(w * seaScale); sea.height = Math.round(Math.max(1, sea.clientHeight) * seaScale);
    traffic.width = Math.round(w * boatScale); traffic.height = Math.round(h * boatScale);
    draw(performance.now());
  });
  resize.observe(traffic);
  resize.observe(sea);
  let raf = 0, last = -1e9;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (now - last < 32) return; // ca 30 fps räcker
    last = now;
    draw(now);
  };
  // Vid reducerad rörelse ritas havet bara om när storleken ändras.
  const run = () => {
    cancelAnimationFrame(raf);
    if (!reducedMotion()) raf = requestAnimationFrame(loop);
  };
  run();
  motionQuery.addEventListener('change', run);
  return () => { cancelAnimationFrame(raf); motionQuery.removeEventListener('change', run); resize.disconnect(); water?.free(); };
}
