import { dprFor, onLowFps } from '../../../scripts/dpr';
import { near as whenNear, calm, breathe, picture } from '../../../scripts/near';
import { addStops, JUMP } from '../../../scripts/steps';
import { drift } from '../../../scripts/hold';
import { ahead, mono, paced, CLIMB } from './pace';
import YARD from './yard-stills.json';
import LIGHTS from './yard-lights.json';
type Cam = { x: number; y: number; z: number; pitch: number; yaw: number; roll: number; zoom?: number };
type Photo = Cam & { w: number; h: number; P: number };
type Spot = { i: number; bay: number; side: number; tier: number; x: number };
type M4 = Float32Array;
const html = document.documentElement;
const root = document.querySelector<HTMLElement>('[data-ys]');
const motion = html.classList.contains('motion') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = root?.querySelector<HTMLCanvasElement>('.ys__gl');
const lite = html.classList.contains('lite');
const ctxOpt: WebGLContextAttributes = { alpha: true, premultipliedAlpha: true, antialias: true };
// WebGL 2 where there is one: only it can make smaller copies (mipmaps) of pictures of any size, so ribs don't shimmer
const gl2 = lite || !motion ? null : canvas?.getContext('webgl2', ctxOpt) ?? null;
const gl = (gl2 ?? (lite || !motion ? null : canvas?.getContext('webgl', ctxOpt) ?? null)) as WebGLRenderingContext | null;

if (root && canvas && gl) {
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const clients: { name: string; more: boolean }[] = JSON.parse(root.dataset.clients!);
  const track = $('.ys__track'), stage = $('.ys__stage'), head = $('.ys__head'), read = $('[data-ys-read]'), trust = $('[data-ys-trust]'), glowEl = $('[data-ys-glow]'), loadEl = $('.ys__load');
  const tags = [...root.querySelectorAll<HTMLElement>('[data-ys-tag]')].map((el) => ({
    el, br: el.querySelector<HTMLElement>('.ys__br')!, lead: el.querySelector<HTMLElement>('.ys__lead')!, name: el.querySelector<HTMLElement>('.ys__name')!,
    k: el.querySelector<HTMLElement>('[data-k]')!, n: el.querySelector<HTMLElement>('[data-n]')!, who: -1, nw: 0, nh: 0,
  }));
  const pinEls = [...root.querySelectorAll<HTMLElement>('.ys__pin')], pinAt = YARD.pins as ([number, number, number] | null)[];
  const spots = YARD.spots as Spot[], PHOTOS = YARD.photos as Record<string, Photo>;
  const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); };
  const io = (v: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(v));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const glerp = (a: number, b: number, t: number) => a * Math.pow(b / a, t);
  const span = (q: number, a: number, b: number) => clamp((q - a) / (b - a));

  /* ================================================================ the model: option 1's stacks as plain blocks */
  const L = 292, W = 58, H = 62, A = 360, G = 28, PITCH = L + G, NB = 8, LY = NB * PITCH - G, CP = W + 8, BACK = 5;
  const Z2 = A / 2 + (BACK + 1) * CP + 300, FAR = 14, PLANE = -4 * H;                 // PLANE: the roofs of the products' boxes on the block
  const COLS = [...Array(BACK + 1).keys()].map((c) => A / 2 + c * CP).concat([...Array(FAR).keys()].map((j) => Z2 + j * CP));
  const bayX1 = (b: number, dx = 0) => dx - b * PITCH - L;
  const verts: number[] = [];                                                          // x y z, the face's normal, sheet uv, who
  const face = (o: number[], u: number[], v: number[], n: number[], uv = [0, 0, 0, 0], who = -1) => {
    const p = (a: number, b: number) => verts.push(o[0] + a * u[0] + b * v[0], o[1] + a * u[1] + b * v[1], o[2] + a * u[2] + b * v[2], n[0], n[1], n[2], uv[0] + a * (uv[2] - uv[0]), uv[1] + b * (uv[3] - uv[1]), who);
    p(0, 0); p(1, 0); p(1, 1); p(0, 0); p(1, 1); p(0, 1);
  };
  let at = 0;
  for (const dx of [-(LY + A), 0, LY + A]) for (const sZ of [1, -1]) {
    // a wall between two stacks of a row shows only above the lower one
    const first = at; const tier = (c: number, b: number) => (c < 0 || c >= COLS.length || b < 0 || b >= NB ? 0 : +YARD.tiers[first + c * NB + b]);
    COLS.forEach((zc, c) => { for (let b = 0; b < NB; b++) {
      const h = tier(c, b); at++;
      if (!h) continue;
      const x1 = bayX1(b, dx), z1 = sZ > 0 ? zc : -zc - W, y = -h * H;
      const lo = c === 0 || c === BACK + 1 ? 0 : tier(c - 1, b), hi = c === BACK || c === COLS.length - 1 ? 0 : tier(c + 1, b);
      const [zn, zp] = sZ > 0 ? [lo, hi] : [hi, lo];                                   // the neighbour toward -z, toward +z
      face([x1, y, z1], [L, 0, 0], [0, 0, W], [0, -1, 0]);
      if (zp < h) face([x1, y, z1 + W], [L, 0, 0], [0, (h - zp) * H, 0], [0, 0, 1]);
      if (zn < h) face([x1 + L, y, z1], [-L, 0, 0], [0, (h - zn) * H, 0], [0, 0, -1]);
      face([x1 + L, y, z1 + W], [0, 0, -W], [0, h * H, 0], [1, 0, 0]);
      face([x1, y, z1], [0, 0, W], [0, h * H, 0], [-1, 0, 0]);
    } });
  }
  face([-30000, 0, -30000], [60000, 0, 0], [0, 0, 60000], [0, -1, 0]);                  // the ground
  const N0 = verts.length / 9;
  // over the photographs: the road's words (who -2), then each partner's side with the mark on it
  const R = YARD.road;
  face([R.x0 - R.len, -0.4, R.hw], [0, 0, -2 * R.hw], [R.len, 0, 0], [0, -1, 0], [0, 0, 1, 1], -2);
  for (const s of spots) {
    const x1 = s.x - L / 2, y = -(s.tier + 1) * H, u0 = (s.i % 2) / 2, v0 = (s.i >> 1) / 8, uv = [u0, v0, u0 + 0.5, v0 + 0.125];
    if (s.side > 0) face([x1 + L, y, A / 2 - 0.5], [-L, 0, 0], [0, H, 0], [0, 0, -1], uv, s.i); else face([x1, y, -A / 2 + 0.5], [L, 0, 0], [0, H, 0], [0, 0, 1], uv, s.i);
  }
  const N1 = verts.length / 9;
  // (round 20: the yard's gantries are out of the photographs, so their lamps are out too; the quay's tall cranes keep theirs)
  const GANTRY = -528, lampsOn = LIGHTS.lamps.filter((l) => l[5] !== GANTRY), glowsOn = LIGHTS.glows.filter((g) => g[1] !== GANTRY);
  /* night (dark theme): the yard under its lamps, as in the 3D yard (its lamps, glows and trucks: yard-lights.json). Drawn only
     at night: the masts and lamp posts, then the glows and the trucks' headlights on the ground (uv past 2: a cool light) */
  for (const [x, z, , , , y] of lampsOn) {
    if (y !== -720 && y !== -190) continue;                                            // the cranes' lights hang on the cranes
    const w = y === -720 ? 12 : 8, s = w / 2;
    face([x - s, y, z + s], [w, 0, 0], [0, -y, 0], [0, 0, 1]); face([x + s, y, z - s], [-w, 0, 0], [0, -y, 0], [0, 0, -1]);
    face([x + s, y, z + s], [0, 0, -w], [0, -y, 0], [1, 0, 0]); face([x - s, y, z - s], [0, 0, w], [0, -y, 0], [-1, 0, 0]);
    if (y === -720) face([x - 30, y - 8, z - 30], [60, 0, 0], [0, 0, 60], [0, -1, 0]);
  }
  const N2 = verts.length / 9;
  for (const [x, y, z, g, cool] of glowsOn) {
    const k = cool * 2, uv = [k, 0, k + 1, 1];
    face([x - g, y, z - g], [2 * g, 0, 0], [0, 0, 2 * g], [0, -1, 0], uv); face([x - g, y - g, z], [2 * g, 0, 0], [0, 2 * g, 0], [0, 0, 1], uv); face([x, y - g, z - g], [0, 0, 2 * g], [0, 2 * g, 0], [1, 0, 0], uv);
  }
  const N3 = verts.length / 9;
  for (const [x, z, d] of LIGHTS.trucks) face([x, -0.5, z - 90 * d], [d * 420, 0, 0], [0, 0, d * 180], [0, -1, 0], [0, 0, 1, 1]);
  const N4 = verts.length / 9;
  // the partners' boxes have a lamp of their own: their sides along the aisle, and the roofs the pins stand on
  for (const s of spots) { const x = s.x - L / 2, y = -(s.tier + 1) * H, z = s.side * (A / 2); face([x, y, z], [L, 0, 0], [0, H, 0], [0, 0, -s.side], undefined, s.i); face([x, y, s.side > 0 ? z : z - W], [L, 0, 0], [0, 0, W], [0, -1, 0], undefined, s.i); }
  for (const p of pinAt) if (p) face([p[0] - L / 2, p[1], p[2] - W / 2], [L, 0, 0], [0, 0, W], [0, -1, 0]);
  const N5 = verts.length / 9;
  const SKY0 = N5; verts.push(...[[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].flatMap(([x, y]) => [x, y, 1, 0, 0, 0, 0, 0, -3]));

  /* ================================================================ drawing: each point takes its colour from the photographs that
     see it, the nearest and most face-on one the most */
  /* round 20: two programs from one text. n: how many photographs it reads. 2 for the aisle and the view from the air; 4 for the climb,
     which also looks up what each of them can't see (and costs a weak phone more, so only there) */
  const all = (n: number, f: (i: number, c: string) => string, by = ' ') => [...'xyzw'].slice(0, n).map((c, i) => f(i, c)).join(by);
  const VS = (n: number) => `attribute vec3 aP, aN; attribute vec3 aU; uniform mat4 uM, uI, uH[${n}]; uniform vec3 uC[${n}]; uniform float uGl[16];
    varying vec3 vP, ${all(n, (i) => `vH${i}`, ', ')}; varying vec${n} vF; varying vec3 vU; varying float vSky;
    void main() {
      vec4 p = vec4(aP, 1.); vSky = aU.z < -2.5 ? 1. : 0.;
      if (vSky > .5) { vec4 d = uI * vec4(aP.xy, 1., 1.); p = vec4(d.xyz, 0.); gl_Position = vec4(aP.xy, .99999, 1.); vF = vec${n}(1.); }
      else { gl_Position = uM * p; vF = vec${n}(${all(n, (i) => `dot(aN, uC[${i}] - aP)`, ', ')}); }
      vP = p.xyz; ${all(n, (i) => `vH${i} = (uH[${i}] * p).xyw;`)}
      vU = vec3(aU.xy, 0.); if (aU.z > -.5) for (int i = 0; i < 16; i++) if (abs(float(i) - aU.z) < .5) vU.z = uGl[i];
    }`;
  const FS = (n: number) => `${gl2 && n > 2 ? '#define SEEN 1\n' : ''}precision highp float; precision highp sampler2D;
    uniform sampler2D ${all(n, (i) => `uT${i}, uD${i}`, ', ')}, uS; uniform mat4 uH[${n}]; uniform vec3 uC[${n}], uE, uFog; uniform vec${n} uW, uPx, uAir, uHid; uniform float uDim, uNight, uFd, uKind, uFade;
    uniform sampler2D uLx; uniform vec4 uLB, uDL;
    varying vec3 vP, ${all(n, (i) => `vH${i}`, ', ')}; varying vec${n} vF; varying vec3 vU; varying float vSky;
    const vec3 LU = vec3(.299, .587, .114), HAZE = vec3(.21, .172, .158);              // the port's own light in the night haze
    // night, as the 3D yard: the moon (a navy ambient), the lamps' pools (a map over the ground) and the drone's own light
    vec3 lamps() {
      vec2 d = (vP.xz - uDL.xy) * uDL.z;
      return vec3(.045, .06, .105) + texture2D(uLx, (vP.xz - uLB.xy) * uLB.zw).rgb * mix(1.7, .71, smoothstep(-430., -560., vP.y)) + uDL.w * exp(-dot(d, d)) * vec3(.9, .94, 1.)
        + smoothstep(600., 3600., distance(vP, uE)) * uFd * 2380. * vec3(.8, .64, .46);                  // the far end of the aisle, under its own floodlights
    }
    vec3 air(vec3 c) { return mix(c, HAZE, min(.6, 1. - exp(-distance(vP, uE) * uFd))); }                  // never all haze: the distance stays in sight
    // the night sky: the photograph's, dark, with the port's glow on the horizon and the cranes in front of it
    vec3 nightSky(vec3 c) {
      float l = dot(c, LU), up = max(-normalize(vP).y, 0.);
      float bare = smoothstep(.45, .78, l);                                             // 1: open sky; 0: something standing before it
      return (vec3(.052, .07, .12) + vec3(.56, .37, .21) * exp(-up * 7.5)) * mix(.16, 1.08, bare) + c * vec3(.5, .39, .27) * (1. - bare) * smoothstep(.06, .03, up);
    }
    vec3 dusk(vec3 c) { float g = dot(c, LU); return mix(vec3(g), c, .85) * vec3(.95, 1., 1.08); }    // the photographs' sunset, taken back a little
    // round 20: is this point in the photograph, or behind something in it? Its distance against the model's own from the same
    // camera, a pixel or two to every side (the photographs stand that far off the model)
    float seen(sampler2D t, vec2 u, float z, float f, float d, float px) {
      float c = clamp(f / d, .02, 1.), bias = 7. + 4. * z / px * min(sqrt(1. - c * c) / c, 40.), n = 0.;
      for (int i = 0; i < 4; i++) {
        vec2 o = i == 0 ? vec2(-1., -.4) : i == 1 ? vec2(.4, -1.) : i == 2 ? vec2(1., .4) : vec2(-.4, 1.);
        vec2 at = u + o * vec2(.0013, .0023); float k = texture2D(t, vec2(at.x, 1. - at.y)).r * 2. - 1.;
        n += step(z - bias, 2400000. / (60020. - k * 59980.));
      }
      return n * n / 16.;
    }
    // hid: what is left of the weight where it isn't seen (1: not looked up)
    float weight(sampler2D t, vec3 h, float f, float d, float w, float px, float air, float hid) {
      if (w <= 0. || h.z < 1e-4) return 0.;
      vec2 u = h.xy / h.z, e = min(u, 1. - u);
      float edge = smoothstep(0., .24, min(e.x, e.y));
      edge = vSky > .5 ? edge : edge * edge * edge;                                       // a soft seam even where this one is far sharper than the next (its frame showed as a line on the road)
      if (vSky > .5) return w * (edge + 1e-5);
      float res = px * max(f, 0.) / (d * d), v = 1.;
      #ifdef SEEN
      if (hid < .99 && edge > 0. && f > 0.) v = max(seen(t, u, h.z, f, d, px), hid);
      #endif
      if (air > .5) v *= smoothstep(.01, .14, f / d) + 1e-4;                              // a wall seen almost edge-on from the air: its picture is a smear
      return w * v * (edge + 1e-7) * pow(res, 1.6) + 1e-12 * w;
    }
    vec3 look(vec${n} w, ${all(n, (i) => `vec3 h${i}`, ', ')}, float fog) {
      vec3 c = vec3(0.);
      ${all(n, (i, c) => `if (w.${c} > 0.) c += w.${c} * mix(texture2D(uT${i}, h${i}.xy / h${i}.z).rgb, uFog, fog * uAir.${c});`, '\n      ')}
      return c;
    }
    void main() {
      if (uKind > 2.5 && (uKind < 5.5 || uKind > 6.5)) {
        if (uKind < 3.5) { gl_FragColor = vec4(air(vec3(.3, .31, .33) * lamps()) * uDim, 1.); return; }
        float id = floor(vU.x * .5 + .001), cool = step(.5, id), a; vec2 t = vec2(vU.x - 2. * id, vU.y);
        if (uKind < 4.5 || uKind > 6.5) { float r = length(t - .5) * 2.; a = r >= 1. ? 0. : pow(1. - r, 3.) * .75 + .5 * smoothstep(.2, .05, r); }                     // a lamp's glow
        else { float y = abs(t.y - .5) * 2., s = mix(.1, .88, t.x); a = .62 * pow(1. - t.x, 1.7) * smoothstep(s, s * .35, y) * smoothstep(0., .05, t.x); }   // a headlight's cone
        a = min(a, 1.) * uDim * (uKind > 6.5 ? uFade : 1.); gl_FragColor = vec4((id > 1.5 ? vec3(1., .26, .16) : mix(vec3(1., .88, .68), vec3(.92, .96, 1.), cool)) * a, a); return;
      }
      vec${n} w = vec${n}(${all(n, (i, c) => `weight(uD${i}, vH${i}, vF.${c}, distance(vP, uC[${i}]), uW.${c}, uPx.${c}, uAir.${c}, uHid.${c})`, ',\n        ')}), one = vec${n}(1.);
      float s = dot(w, one), fog = vSky > .5 ? 1. : 1. - exp(-distance(vP, uE) * uFd);
      vec3 c; w = s > 0. ? w / s : vec${n}(0.);
      w *= step(.004, w); w /= max(dot(w, one), 1e-6);                         // what nobody could see in the mix isn't read
      c = s > 0. ? look(w, ${all(n, (i) => `vH${i}`, ', ')}, fog) : uFog;
      float a = 1.;
      vec3 own = vec3(.6, .52, .37) * (1. + .55 * vU.z) + vU.z * vec3(.16, .1, .03);     // a partner's own lamp, brighter as the drone passes
      if (uKind > 5.5) { gl_FragColor = vec4(dusk(c) * own * (1. - fog) * uDim, 0.); return; }   // added to what the yard's lamps give
      if (uKind > .5) {
        vec4 m = texture2D(uS, vU.xy);                                                  // premultiplied
        float l = dot(c, LU), k;
        if (uKind > 1.5) k = clamp(l / .52, .5, 1.15);                                  // the road: the photograph's light and shadows on it
        else {
          // the steel's ribs: this point against the steel beside it, along the box
          ${all(n, (i) => `vec3 x${i} = uH[${i}][0].xyw;`)} float n = 0.;
          for (int i = 0; i < 4; i++) { float o = i == 0 ? -10. : i == 1 ? -4.5 : i == 2 ? 4. : 9.5; n += dot(look(w, ${all(n, (i) => `vH${i} + x${i} * o`, ', ')}, fog), LU); }
          k = (1. + (clamp(l / max((n + l) / 5., .02), .6, 1.4) - 1.) * .7) * .93;
        }
        a = m.a * uFade * .97;
        vec3 ink = mix(m.rgb * k, uFog * m.a, 1. - exp(-distance(vP, uE) * .00032));
        if (uNight > .5) {
          ink = mix(m.rgb * k * (lamps() + (uKind > 1.5 ? vec3(0.) : own)), HAZE * m.a, min(.6, fog));
          gl_FragColor = vec4(ink * uFade * .97, a); return;
        }
        c = ink * uFade * .97 + c * (1. - a) * vU.z * vec3(.34, .25, .12) * uFade;       // the box beside the drone, warmly lit
        gl_FragColor = vec4(c, a); return;
      }
      if (uNight > .5) c = vSky > .5 ? nightSky(c) : air(dusk(c) * lamps());
      gl_FragColor = vec4(c * uDim, 1.);
    }`;
  const sh = (t: number, src: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, src); gl.compileShader(o); return o; };
  type Prog = { n: number; pr: WebGLProgram; u: Record<string, WebGLUniformLocation | null>; set: boolean };
  const program = (n: number): Prog => {
    const pr = gl.createProgram()!;
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS(n))); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS(n)));
    ['aP', 'aN', 'aU'].forEach((a, i) => gl.bindAttribLocation(pr, i, a)); gl.linkProgram(pr);
    return { n, pr, u: {}, set: false };
  };
  const lean = program(2), full = program(4);
  let u = lean.u;
  const use = (g: Prog) => {
    gl.useProgram(g.pr); u = g.u;
    if (g.set) return;
    g.set = true;
    for (let i = 0; i < gl.getProgramParameter(g.pr, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(g.pr, i)!.name.replace('[0]', ''); u[n] = gl.getUniformLocation(g.pr, n); }
    for (let i = 0; i < g.n; i++) { if (u[`uT${i}`]) gl.uniform1i(u[`uT${i}`], [0, 1, 2, 6][i]); if (u[`uD${i}`]) gl.uniform1i(u[`uD${i}`], 7 + i); }
    gl.uniform1i(u.uS, 3); gl.uniform1i(u.uLx, 5); gl.uniform4f(u.uLB, LX0, LZ0, 1 / (LX1 - LX0), 1 / (LZ1 - LZ0));
  };
  let ok = false;
  /* every lamp's pool on one map over the whole area, painted the first time the night is seen */
  const LX0 = -7600, LX1 = 5200, LZ0 = -5200, LZ1 = 4600;
  let lux: WebGLTexture | null = null;
  const lightMap = () => {
    if (lux) return;
    const n = 512, c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = c.height = n;
    x.fillStyle = '#000'; x.fillRect(0, 0, n, n); x.globalCompositeOperation = 'lighter';
    for (const [lx, lz, r, i, cool] of lampsOn) {
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 1), col = cool ? '235,245,255' : '255,214,153';
      for (const [t, k] of [[0, 1], [0.18, 0.82], [0.42, 0.36], [0.68, 0.08], [1, 0]]) g.addColorStop(t, `rgba(${col},${(i * k).toFixed(3)})`);
      x.save(); x.translate(((lx - LX0) * n) / (LX1 - LX0), ((lz - LZ0) * n) / (LZ1 - LZ0)); x.scale((r * n) / (LX1 - LX0), (r * n) / (LZ1 - LZ0)); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore();
    }
    lux = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, lux); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR);
  };
  /* night: the lights on the cranes and masts in the photographs' distance, each photograph's own (it fades with it): put far
     out along the line from its camera through that point of the picture */
  const farAt: Record<string, [number, number]> = {};
  const farLights = () => {
    for (const [f, [c1, c2, mast, close]] of Object.entries(LIGHTS.far as Record<string, (number[] | null)[]>)) {
      const p = PHOTOS[f], T = turn(p), D = 20000, first = verts.length / 9;
      const at = (u: number, v: number, px: number, kind: number) => {                   // kind 0 warm, 1 white, 2 red; px: its size in the picture
        const x = ((u - 0.5) * p.w) / p.P, y = ((v - 0.5) * p.h) / p.P, g = (px * D) / p.P;
        const X = p.x + D * (T[0] * x + T[1] * y - T[2]), Y = p.y + D * (T[4] * x + T[5] * y - T[6]), Z = p.z + D * (T[8] * x + T[9] * y - T[10]);
        face([X, Y - g, Z + g], [0, 0, -2 * g], [0, 2 * g, 0], [1, 0, 0], [kind * 2, 0, kind * 2 + 1, 1]);
      };
      for (const c of [c1!, c2!]) {
        const [u, v, u0, u1, vb] = c;
        at(u, v, 9, 2); at(u1, vb, 6, 2);                                                // red on its top and the tip of its boom
        for (const t of [0.05, 0.42, 0.76]) at(lerp(u0, u1, t), vb + 0.002, t === 0.42 ? 17 : 10, 1);   // white along the boom
        at(u - 0.2 * (u1 - u0), lerp(vb, 0.448, 0.45), 13, 0); at(u + 0.12 * (u1 - u0), lerp(vb, 0.448, 0.5), 11, 0);
      }
      at(mast![0], mast![1], 20, 0); if (close) at(close[0], close[1], 34, 0);
      farAt[f] = [first, verts.length / 9 - first];
    }
  };
  const startGl = () => {
    for (const { pr } of [lean, full]) if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn('yard:', gl.getProgramInfoLog(pr)); return; }
    ok = true;
    farLights();
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); }
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.polygonOffset(-1, -2);
  };

  /* camera matrices as option 1's (CSS convention, y down) */
  const mul = (a: M4, b: M4) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const rot = (d: number, f: (c: number, s: number) => number[]) => { const a = (d * Math.PI) / 180; return new Float32Array(f(Math.cos(a), Math.sin(a))); };
  const rx = (d: number) => rot(d, (c, s) => [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
  const ry = (d: number) => rot(d, (c, s) => [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
  const rz = (d: number) => rot(d, (c, s) => [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const turn = (c: Cam) => mul(rz(c.roll), mul(rx(-c.pitch), ry(c.yaw)));
  const tr = (x: number, y: number, z: number) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const persp = (P: number, w: number, h: number, n: number, f: number) => new Float32Array([(2 * P) / w, 0, 0, 0, 0, (-2 * P) / h, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
  /* a photograph's own camera: a world point to its place in the picture (0-1, from the top left) */
  const half = new Float32Array([0.5, 0, 0, 0, 0, -0.5, 0, 0, 0, 0, 1, 0, 0.5, 0.5, 0, 1]);
  const photoM = (p: Photo) => mul(half, mul(persp(p.P, p.w, p.h, 20, 60000), mul(turn(p), tr(-p.x, -p.y, -p.z))));

  /* round 20: how far the model stands from a photograph's camera, in every second pixel of it (WebGL 2) */
  let depthPr: WebGLProgram | null = null, fbo: WebGLFramebuffer | null = null;
  const depthOf = (p: Photo): WebGLTexture | null => {
    if (!gl2) return null;
    if (!depthPr) {
      depthPr = gl2.createProgram()!;
      gl2.attachShader(depthPr, sh(gl2.VERTEX_SHADER, 'attribute vec3 aP; uniform mat4 uM; void main() { gl_Position = uM * vec4(aP, 1.); }')); gl2.attachShader(depthPr, sh(gl2.FRAGMENT_SHADER, 'precision lowp float; void main() { gl_FragColor = vec4(1.); }'));
      gl2.bindAttribLocation(depthPr, 0, 'aP'); gl2.linkProgram(depthPr); fbo = gl2.createFramebuffer();
    }
    const w = Math.round(p.w / 2), h = Math.round(p.h / 2), t = gl2.createTexture()!;
    gl2.activeTexture(gl2.TEXTURE4); gl2.bindTexture(gl2.TEXTURE_2D, t); gl2.texStorage2D(gl2.TEXTURE_2D, 1, gl2.DEPTH_COMPONENT24, w, h);
    for (const f of [gl2.TEXTURE_MIN_FILTER, gl2.TEXTURE_MAG_FILTER]) gl2.texParameteri(gl2.TEXTURE_2D, f, gl2.NEAREST);
    for (const f of [gl2.TEXTURE_WRAP_S, gl2.TEXTURE_WRAP_T]) gl2.texParameteri(gl2.TEXTURE_2D, f, gl2.CLAMP_TO_EDGE);
    gl2.bindFramebuffer(gl2.FRAMEBUFFER, fbo); gl2.framebufferTexture2D(gl2.FRAMEBUFFER, gl2.DEPTH_ATTACHMENT, gl2.TEXTURE_2D, t, 0);
    gl2.viewport(0, 0, w, h); gl2.useProgram(depthPr); gl2.clear(gl2.DEPTH_BUFFER_BIT); gl2.disable(gl2.BLEND);
    gl2.uniformMatrix4fv(gl2.getUniformLocation(depthPr, 'uM'), false, mul(persp(p.P, p.w, p.h, 20, 60000), mul(turn(p), tr(-p.x, -p.y, -p.z))));
    gl2.drawArrays(gl2.TRIANGLES, 0, N0); gl2.bindFramebuffer(gl2.FRAMEBUFFER, null); gl2.bindTexture(gl2.TEXTURE_2D, null);
    return t;
  };

  let P = 900, sw = 1, sh2 = 1, dpr = 1, tall = false, kAir = 1, ready = false, MVP: M4 = new Float32Array(16);
  let night = html.dataset.theme === 'dark';
  const FOG: [number, number, number] = [0.93, 0.76, 0.66];
  const glow = new Float32Array(16);

  /* ================================================================ the photographs' files, one after another, in the order they are seen */
  type Tex = { t: WebGLTexture; d: WebGLTexture | null; m: M4; p: Photo };
  const texs = new Map<string, Tex>(), lost = new Set<string>();                         // lost: a file that would not come
  const still = root.querySelector<HTMLImageElement>('.ys__still')!;
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  // the first photograph, shown as a picture until the canvas is up: the drone already drifts (round 16)
  still.loading = 'eager';
  let calmStill: ReturnType<typeof drift> | null = drift(still, 1.035, 1.08, 6000);
  let marksT: WebGLTexture | null = null, roadT: WebGLTexture | null = null;
  const upload = (src: TexImageSource, premul: boolean) => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul);
    gl.texImage2D(gl.TEXTURE_2D, 0, premul ? gl.RGBA : gl.RGB, premul ? gl.RGBA : gl.RGB, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (gl2) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return t;
  };
  const dir = '/images/lab/yard-stills/';
  const photo = (name: string, premultiply = false) => picture([`${dir}${name}.avif`, `${dir}${name}.webp`], { premultiply });
  /* round 19 (speed): the first photograph, the floor and the names are all the yard needs to begin. The others wait for the first
     scroll, touch or key: the hero's flight leaves them time, and who only reads the first screen doesn't download them */
  const moved = new Promise<void>((ok) => {
    if (scrollY > 0) { ok(); return; }
    const on = ['scroll', 'touchstart', 'keydown', 'wheel'] as const, go = () => { on.forEach((e) => removeEventListener(e, go)); ok(); };
    on.forEach((e) => addEventListener(e, go, { passive: true }));
  });
  const ORDER = ['a', 'b', 'm', 'c', 'g', 'd', 'e', 'f'] as const, AIR = 'gdef';
  type K6 = (typeof ORDER)[number];
  const fileOf = (k: K6) => (tall ? (!AIR.includes(k) ? `p${k}` : sw < 700 ? `${k}s` : k) : k);
  let round = 0;                                                                        // turned from upright to wide: a new round, the old one stops
  const getAll = async () => {
    const mine = ++round;
    if (!ok) startGl();
    if (!ok) return;
    const soon = () => track.getBoundingClientRect().top < innerHeight * 1.2;
    const put = async (k: K6) => {
      const f = fileOf(k), p = PHOTOS[f], src = await photo(f);
      await calm(soon, 200);
      if (mine !== round) return;
      texs.set(k, { t: upload(src, false), d: depthOf(p), m: photoM(p), p });
      if ('close' in src) src.close();
      if (ready) { await breathe(); warm([SEQ.find(([v]) => v === k)?.[1] ?? 0.9]); }
    };
    const small = async (f: string) => { const s = await photo(f, true); return { s: s as TexImageSource, pre: !('close' in s) }; };
    const up = (v: { s: TexImageSource; pre: boolean }) => {
      // (a bitmap comes premultiplied already: the unpack flag is for elements only)
      const t = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, v.pre);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v.s);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
      if (gl2) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      return t;
    };
    const marks = small('marks'), road = small('road');
    await put('a');
    if (mine !== round) return;
    marksT ??= up(await marks); roadT ??= up(await road);
    warm([0.435, 0.2]); ready = true; root.classList.add('is-ready'); calmStill?.(600); calmStill = null; readScroll(); q = qT; kick();
    await moved;
    for (const k of ORDER.slice(1)) { if (mine !== round) return; await put(k).catch(() => { lost.add(k); }); kick(); }
    // round 20: the climb's pictures read four photographs at once; each set's first use stopped a weak phone as the climb began
    for (const v of [0.4, 0.43, 0.48, 0.53]) { await calm(); if (mine !== round) return; warm([v]); }
    sizeGlow();
    if (await air.paint([...pinEls.filter((_, k) => pinWH[k][0]), glowEl], () => mine !== round)) primed = true;
  };

  /* ================================================================ the flight (option 1's, through the photographs' cameras) */
  const LEN = 6, LEAD = 270, WIN = 150 + LEAD;                  // screens of flight; px of hand-in (LEAD, round 16: the products wait under the yard's slower fade)
  const Q = { glide: [0.04, 0.4], rise: [0.4, 0.56], top: 0.56, drift: 0.61, focus: 0.74, end: 0.96 };
  const Q_AIR = 0.585;
  const GL0 = { x0: 760, x1: -1750, h0: 122, h1: 150, p0: 3, p1: 9 };
  const ZM = 2.1, EP = PHOTOS.e, FP = PHOTOS.f, ALT = -PLANE + (-EP.y + PLANE) / ZM;   // e's height through the ordinary lens
  const qAtX = (x: number) => { const e = clamp((GL0.x0 - x) / (GL0.x0 - GL0.x1)); return Q.glide[0] + (Math.acos(1 - 2 * e) / Math.PI) * (Q.glide[1] - Q.glide[0]); };
  const bayQ = (b: number) => qAtX(640 + bayX1(b) + L / 2);
  const QB = bayQ(1), QC = Math.min(bayQ(NB - 1), Q.rise[0] - 0.01);
  /* which photographs colour the frame at q, and how much */
  const SEQ: [K6, number][] = [['a', 0.02], ['b', QB], ['m', bayQ(4)], ['c', QC], ['g', 0.462], ['d', 0.502], ['e', Q.top]];
  const pairs = (q: number): [K6, number][] => {
    if (q >= Q.top) return [['e', 1 - 0.985 * smooth(span(q, 0.66, 0.78))], ['f', smooth(span(q, 0.62, 0.76)) ** 2]];
    let n = 0; while (n + 2 < SEQ.length && q >= SEQ[n + 1][1]) n++;
    const [i, qi] = SEQ[n], [j, qj] = SEQ[n + 1], t = span(q, qi, qj);
    const l: [K6, number][] = [[i, 1 - smooth((t - 0.72) / 0.28)], [j, smooth(t / 0.5) ** 2]];
    // climbing: what neither sees (the far blocks) from the photograph of the whole terminal, faintly, so only there
    // (and as the climb starts, the walls beside the drone, outside c's frame, from m, which looked along them)
    if (q > QC && j !== 'e') l.push(['m', 0.03 * (1 - smooth(span(q, 0.47, 0.495)))], ['e', 0.004 * smooth(span(q, QC, QC + 0.02))]);
    return l;
  };

  const su = document.querySelector<HTMLElement>('[data-su]');
  const suTrack = su?.querySelector<HTMLElement>('.su__track') ?? null, suStage = su?.querySelector<HTMLElement>('.su__stage') ?? null;
  const suSection = su?.closest<HTMLElement>('section') ?? null;
  const suTiles = su ? [...su.querySelectorAll<HTMLElement>('.su__tk')] : [], PN = suTiles.length;
  const suSlots = su ? [...su.querySelectorAll<HTMLElement>('.su__slot')] : [], suRoofs = su ? [...su.querySelectorAll<HTMLElement>('.su__roof')] : [];
  const load = suTiles.map(() => { const i = document.createElement('i'); i.className = 'ys__box'; i.append(document.createElement('b'), document.createElement('s')); loadEl.append(i); return i; });
  let handin = false;
  type Key = { q: number; x: number; z: number; s: number };                             // s: px on the stage for one world px, at PLANE
  type SRect = { x: number; y: number; w: number; h: number };
  let KEY: Key[] = [], END = { x: FP.x, z: FP.z, s: 1 }, GC = { x: FP.x, z: FP.z }, PB: [number, number][] = [];
  const CJ = 3, yardCell = (b: number, r: number): [number, number] => [bayX1(b + 1), -(Z2 + (CJ + 7 - r) * CP) - W];
  const gridOf = (v: number[], tol: number) => {
    const g: number[] = [];
    for (const x of [...v].sort((a, b) => a - b)) if (!g.length || x - g[g.length - 1] > tol) g.push(x);
    return v.map((x) => { let k = 0; while (k + 1 < g.length && x > g[k + 1] - tol) k++; return k; });
  };
  /* the products' boxes on the block in their tiles' grid, and the flight's end: straight above them, each exactly its
     tile's size; each tile is told where it stands at first (data-yx, data-yy), as option 1 does */
  const layout = (rs: SRect[] | null) => {
    if (!rs || !PN) { PB = []; END = { x: FP.x, z: FP.z, s: Math.max(sw / 1200, sh2 / 900) }; GC = { x: FP.x, z: FP.z }; return; }
    const cols = gridOf(rs.map((r) => r.x), rs[0].w / 2), rows = gridOf(rs.map((r) => r.y), rs[0].h / 2);
    const C = Math.min(6, Math.max(...cols) + 1), Rr = Math.min(8, Math.max(...rows) + 1), b0 = Math.floor((6 - C) / 2), r0 = Math.floor((8 - Rr) / 2);
    PB = cols.map((c, i) => yardCell(b0 + C - 1 - Math.min(c, C - 1), r0 + Math.min(rows[i], Rr - 1)));
    const xs = PB.map((c) => c[0]), zs = PB.map((c) => c[1]);
    GC = { x: (Math.min(...xs) + Math.max(...xs) + L) / 2, z: (Math.min(...zs) + Math.max(...zs) + W) / 2 };
    const s = rs[0].w / L, mid = (a: number[], b: number[]) => (Math.min(...a) + Math.max(...b)) / 2;
    const cx = mid(rs.map((t) => t.x), rs.map((t) => t.x + t.w)), cy = mid(rs.map((t) => t.y), rs.map((t) => t.y + t.h));
    suTiles.forEach((el, i) => {
      el.dataset.yx = (cx + (PB[i][0] + L / 2 - GC.x) * s - (rs[i].x + rs[i].w / 2)).toFixed(1);
      el.dataset.yy = (cy + (PB[i][1] + W / 2 - GC.z) * s - (rs[i].y + rs[i].h / 2)).toFixed(1);
    });
    END = { x: GC.x - (cx - sw / 2) / s, z: GC.z - (cy - sh2 / 2) / s, s };
  };
  const keys = () => {
    // the lens from the air reaches only as far as photograph e goes; over the block, as far as f goes
    const s0 = (P * ZM * kAir) / (-EP.y + PLANE), fw = (FP.w * 1750) / 1672 * (tall && sw < 700 ? 840 / 1672 : 1) * 0.96, fh = (FP.h * 1750) / 1672 * 0.96;
    const sF = Math.min(END.s * 0.95, Math.max(sw / fw, sh2 / fh)), rX = Math.max(0, fw / 2 - sw / 2 / sF), rZ = Math.max(0, fh / 2 - sh2 / 2 / sF);
    KEY = [
      { q: Q.top, x: EP.x, z: EP.z, s: s0 },
      { q: Q.drift, x: EP.x, z: EP.z, s: s0 * 1.08 },
      { q: Q.focus, x: clamp(GC.x, FP.x - rX, FP.x + rX), z: clamp(GC.z, FP.z - rZ, FP.z + rZ), s: sF },
      { q: Q.end, x: END.x, z: END.z, s: END.s },
    ];
  };
  const curve = (q: number, get: (k: Key) => number) => mono(q, KEY.map((k) => k.q), KEY.map(get));
  let hv = 0;
  const camAt = (q: number): Cam => {
    if (q <= Q.rise[0]) {
      const t = span(q, Q.glide[0], Q.glide[1]), e = io(t), env = smooth(t / 0.12) * (1 - smooth((t - 0.88) / 0.12));
      const d = Math.sin(t * Math.PI * 2 + 0.6) * env, d2 = Math.sin(t * Math.PI * 5.3 + 1.7) * env;
      const hk = 1 - smooth(span(q, Q.rise[0] - 0.04, Q.rise[0]));
      const w = (a: number, f: number, ph: number) => a * hk * Math.sin(hv * f + ph);
      return { x: lerp(GL0.x0, GL0.x1, e) + w(3, 0.37, 0), y: -lerp(GL0.h0, GL0.h1, t) + w(2, 0.83, 1), z: -18 * d - 4 * d2 + w(3, 0.51, 2),
        pitch: lerp(GL0.p0, GL0.p1, t) + w(0.2, 0.61, 0.5), yaw: -90 + 4 * d + 0.7 * d2 + w(0.3, 0.43, 3), roll: -1.1 * d + w(0.2, 0.71, 4) };
    }
    const zm = 1 + (ZM - 1) * smooth(span(q, Q.rise[0] + 0.8 * (Q.rise[1] - Q.rise[0]), Q.top + 0.004)), k = Math.pow(kAir, smooth(span(q, Q.rise[0], 0.455)));
    if (q <= Q.top) {
      const t = span(q, Q.rise[0], Q.rise[1]), e = io(t);
      return { x: lerp(GL0.x1, EP.x, e), y: PLANE - (glerp(GL0.h1, ALT, smooth(t)) + PLANE) * zm, z: lerp(0, EP.z, e), pitch: lerp(GL0.p1, 90, smooth(t * 1.15)), yaw: lerp(-90, 0, e), roll: 0, zoom: zm * k };
    }
    return { x: curve(q, (o) => o.x), y: PLANE - (P * ZM * kAir) / Math.exp(curve(q, (o) => Math.log(o.s))), z: curve(q, (o) => o.z), pitch: 90, yaw: 0, roll: 0, zoom: ZM * kAir };
  };

  /* round 19 (speed): a picture drawn for one pixel only, so the graphics chip has every shader state and photograph in hand
     before the flight needs them (the first real use of each used to fall inside the flight) */
  const warm = (qs: number[]) => {
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1);
    for (const v of qs) render(camAt(v), v, 0);
    gl.disable(gl.SCISSOR_TEST);
    drawn = -1; kick();
  };
  const render = (c: Cam, q: number, dim: number) => {
    const climbing = q > QC && q < Q.top;
    use(climbing ? full : lean);
    const T = turn(c), near = c.pitch > 60 ? 120 : 20, pj = persp(P * (c.zoom ?? 1), sw, sh2, near, 60000);
    MVP = mul(pj, mul(T, tr(-c.x, -c.y, -c.z)));
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    // the sky's directions: from the screen back through the turn (its transpose)
    const fx = sw / (2 * P * (c.zoom ?? 1)), fy = sh2 / (2 * P * (c.zoom ?? 1)), t = new Float32Array([T[0], T[4], T[8], 0, T[1], T[5], T[9], 0, T[2], T[6], T[10], 0, 0, 0, 0, 1]);
    gl.uniformMatrix4fv(u.uI, false, mul(t, new Float32Array([fx, 0, 0, 0, 0, -fy, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1])));
    gl.uniformMatrix4fv(u.uM, false, MVP); gl.uniform3f(u.uE, c.x, c.y, c.z);
    let on = pairs(q).map(([k, w]) => [texs.get(k), w, k] as const).filter(([x, w]) => x && w > 0);
    if (!on.length) {                                                                   // still on its way: the nearest one that is here
      const at = Math.max(0, SEQ.findIndex(([, v]) => v >= q)), here = ORDER.filter((k) => texs.has(k)), k = [...here].reverse().find((v) => ORDER.indexOf(v) <= at) ?? here[0];
      on = [[texs.get(k), 1, k]];
    }
    const H3 = new Float32Array(64), C3 = new Float32Array(12), w3 = [0, 0, 0, 0], p3 = [1, 1, 1, 1], a3 = [0, 0, 0, 0], h4 = [0, 0, 0, 0];
    // only the climb needs to know what each photograph can't see: in the aisle and from straight above it changes nothing, and each
    // look costs a weak phone time. e is the one that answers where no other sees
    const dim4 = 10 ** (-6 * span(q, QC, QC + 0.03)), N = climbing ? 4 : 2;
    on.length = Math.min(on.length, N);
    on.forEach(([x, w, k], i) => {
      gl.activeTexture(gl.TEXTURE0 + [0, 1, 2, 6][i]); gl.bindTexture(gl.TEXTURE_2D, x!.t);
      if (x!.d) { gl.activeTexture(gl.TEXTURE7 + i); gl.bindTexture(gl.TEXTURE_2D, x!.d); }
      H3.set(x!.m, i * 16); C3.set([x!.p.x, x!.p.y, x!.p.z], i * 3); w3[i] = w; p3[i] = x!.p.P; a3[i] = AIR.includes(k) ? 1 : 0; h4[i] = k === 'e' ? 1 : a3[i] ? 1e-6 : dim4;
    });
    gl.uniformMatrix4fv(u.uH, false, H3.subarray(0, 16 * N)); gl.uniform3fv(u.uC, C3.subarray(0, 3 * N));
    for (const [n, v] of [['uW', w3], ['uPx', p3], ['uAir', a3], ['uHid', h4]] as const) if (u[n]) gl[climbing ? 'uniform4fv' : 'uniform2fv'](u[n], v.slice(0, N));
    gl.uniform3f(u.uFog, ...FOG); gl.uniform1f(u.uFd, 0.00042 * (1 - smooth((c.pitch - 15) / 40)));
    gl.uniform1f(u.uDim, 1 - dim); gl.uniform1f(u.uNight, night ? 1 : 0); gl.uniform1f(u.uKind, 0);
    if (night) { lightMap(); gl.uniform4f(u.uDL, c.x - 440, c.z, 1 / 500, 0.65 * (1 - smooth(span(q, Q.rise[0], Q.top - 0.03)))); }
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, N0);
    if (night) {                                                                         // the masts; and the partners' boxes in their own light
      gl.uniform1f(u.uKind, 3); gl.drawArrays(gl.TRIANGLES, N1, N2 - N1);
      gl.enable(gl.BLEND); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.uniform1fv(u.uGl, glow);
      gl.uniform1f(u.uKind, 6); gl.drawArrays(gl.TRIANGLES, N4, N5 - N4);
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true); gl.disable(gl.BLEND); gl.uniform1f(u.uKind, 0);
    }
    if (c.pitch < 50) gl.drawArrays(gl.TRIANGLES, SKY0, 6);
    const over = 1 - smooth(span(q, Q.rise[0] + 0.004, Q.rise[0] + 0.034));               // gone by the time g, which has them in it, takes over
    if (over > 0 && marksT && roadT) {
      gl.enable(gl.BLEND); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.uniform1f(u.uFade, over); gl.uniform1fv(u.uGl, glow); gl.activeTexture(gl.TEXTURE3);
      if (c.x > R.x0 - R.len - 50) { gl.bindTexture(gl.TEXTURE_2D, roadT); gl.uniform1f(u.uKind, 2); gl.drawArrays(gl.TRIANGLES, N0, 6); }
      gl.bindTexture(gl.TEXTURE_2D, marksT); gl.uniform1f(u.uKind, 1); gl.drawArrays(gl.TRIANGLES, N0 + 6, N1 - N0 - 6);
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true);
    }
    if (night) {                                                                         // the lamps themselves, and the headlights
      gl.enable(gl.BLEND); gl.depthMask(false);
      if (c.pitch < 40) { gl.uniform1f(u.uKind, 7); for (const [, w, k] of on) { const r = farAt[fileOf(k)]; if (r) { gl.uniform1f(u.uFade, w); gl.drawArrays(gl.TRIANGLES, r[0], r[1]); } } }
      gl.uniform1f(u.uKind, 4); gl.drawArrays(gl.TRIANGLES, N2, N3 - N2); gl.uniform1f(u.uKind, 5); gl.drawArrays(gl.TRIANGLES, N3, N4 - N3);
      gl.depthMask(true);
    }
  };
  const project = (x: number, y: number, z: number): [number, number] | null => {
    const m = MVP, w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w < 1) return null;
    return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * 0.5 * sw, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5 * sh2];
  };

  const pinWH = pinEls.map(() => [0, 0]);
  const air = ahead();
  let primed = false;
  const sizeGlow = () => {
    const fs = clamp(sw * 0.036, 30, 54), gy = fs * (sw < 700 ? 1.25 : 0.8) + 16, v = `${fs.toFixed(0)}|${gy.toFixed(0)}`;
    if (glowEl.dataset.v !== v) { glowEl.dataset.v = v; glowEl.style.setProperty('--gs', `${fs.toFixed(0)}px`); glowEl.style.setProperty('--gy', `${gy.toFixed(0)}px`); }
  };
  // the products' boxes wear their tiles' own picture and colour, through every filter the page has on them
  const dress = () => load.forEach((el, i) => {
    const f: string[] = [];
    for (let e: Element | null = suRoofs[i]; e && su!.contains(e); e = e.parentElement) { const v = getComputedStyle(e).filter; if (v && v !== 'none') f.push(v); }
    el.style.filter = f.join(' ');
  });
  const measure = () => {
    sw = stage.clientWidth; sh2 = stage.clientHeight; dpr = dprFor(sw < 700);
    const cw = Math.round(sw * dpr), ch = Math.round(sh2 * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    // the lens: as wide as the photographs allow, a little inside their edges (the drone hovers and turns)
    const was = tall; tall = sw / sh2 < 1.15;
    const a = PHOTOS[tall ? 'pa' : 'a'], fit = (p: Photo, z = 1) => Math.max((sw * p.P) / p.w, (sh2 * p.P) / p.h) / z;
    P = fit(a) * 1.035;
    kAir = tall ? (fit(PHOTOS[sw < 700 ? 'ds' : 'd']) * 1.02) / P : 1;
    if (round && was !== tall) { for (const t of texs.values()) { gl.deleteTexture(t.t); gl.deleteTexture(t.d); } texs.clear(); ready = false; void getAll(); }
    handin = false;
    let rs: SRect[] | null = null;
    if (suSection && suTrack && suStage && suSlots.length && su!.classList.contains('is-pin')) {
      suSection.style.marginTop = '';
      const mt = track.getBoundingClientRect().bottom - stage.offsetHeight - WIN - suTrack.getBoundingClientRect().top;
      suSection.style.marginTop = `${mt.toFixed(1)}px`;
      const sr = suStage.getBoundingClientRect();
      rs = suSlots.map((el) => { const r = el.getBoundingClientRect(); return { x: r.left - sr.left, y: r.top - sr.top, w: r.width, h: r.height }; });
      handin = rs[0].w > 10;
    }
    if (su) { if (handin) { su.dataset.yard = String(WIN - LEAD); su.dataset.lead = String(LEAD); } else { delete su.dataset.yard; delete su.dataset.lead; for (const el of suTiles) { delete el.dataset.yx; delete el.dataset.yy; } } }
    layout(handin ? rs : null); if (su) dress();
    pinEls.forEach((el, k) => { pinWH[k] = [el.offsetWidth, el.offsetHeight]; });
    for (const tg of tags) tg.who = -1;
    keys();
  };
  /* the partners in the aisle: the box beside the drone on each side is lit, framed in focus brackets, its name up */
  type Rect = [number, number, number, number];
  const tagOn = (tg: (typeof tags)[number], s: Spot | null, a: number, avoid: Rect | null = null): Rect | null => {
    const hide = () => { if (tg.el.style.opacity !== '0') tg.el.style.opacity = '0'; return null; };
    if (!s || a < 0.01) return hide();
    const zf = s.side * (A / 2 - 1), yt = -(s.tier + 1) * H;
    const pts = [[-0.28, 0.14], [0.28, 0.14], [-0.28, 0.86], [0.28, 0.86]].map(([fx, fy]) => project(s.x + fx * L, yt + fy * H, zf));
    if (pts.some((p) => !p)) return hide();
    const xs = pts.map((p) => p![0]), ys = pts.map((p) => p![1]);
    const x0 = Math.min(...xs) - 8, x1 = Math.max(...xs) + 8, y0 = Math.min(...ys) - 8, y1 = Math.max(...ys) + 8;
    if (x1 < 0 || x0 > sw || y1 < 0 || y0 > sh2) return hide();
    if (tg.who !== s.i) {
      tg.who = s.i;
      tg.k.textContent = clients[s.i].more ? 'And' : `Partner · Bay ${String(s.bay + 1).padStart(2, '0')}`;
      tg.n.textContent = clients[s.i].more ? `${clients[s.i].name} importers` : clients[s.i].name;
      tg.nw = tg.name.offsetWidth; tg.nh = tg.name.offsetHeight;
      tg.el.classList.remove('is-in'); void tg.el.offsetWidth; tg.el.classList.add('is-in');
    }
    tg.br.style.transform = `translate(${x0.toFixed(1)}px,${y0.toFixed(1)}px)`;
    tg.br.style.width = `${(x1 - x0).toFixed(1)}px`; tg.br.style.height = `${(y1 - y0).toFixed(1)}px`;
    const cx = (x0 + x1) / 2, above = y0 - tg.nh - 26 >= 12, fit = (x: number) => clamp(x, 12, Math.max(12, sw - tg.nw - 12));
    let nx = fit(cx - tg.nw / 2), ny = above ? y0 - tg.nh - 26 : Math.min(sh2 - tg.nh - 12, y1 + 26);
    // the other side's name already there (a narrow screen): step aside, or else stack clear of it
    const hit = () => !!avoid && nx < avoid[0] + avoid[2] + 8 && nx + tg.nw + 8 > avoid[0] && ny < avoid[1] + avoid[3] + 8 && ny + tg.nh + 8 > avoid[1];
    if (hit()) { nx = fit(cx > avoid![0] + avoid![2] / 2 ? avoid![0] + avoid![2] + 8 : avoid![0] - tg.nw - 8); }
    if (hit()) ny = above ? avoid![1] - tg.nh - 8 : avoid![1] + avoid![3] + 8;
    tg.name.style.transform = `translate(${nx.toFixed(1)}px,${ny.toFixed(1)}px)`;
    const lx = clamp(cx, nx + 14, nx + tg.nw - 14), la = above ? ny + tg.nh : y1, lb = above ? y0 : ny;
    tg.lead.style.transform = `translate(${lx.toFixed(1)}px,${la.toFixed(1)}px)`;
    tg.lead.style.height = `${Math.max(0, lb - la).toFixed(1)}px`;
    tg.el.style.opacity = a.toFixed(3);
    return a > 0.15 ? [nx, ny, tg.nw, tg.nh] : null;
  };

  let q = 0, qT = 0, o = 0, raf = 0, on = 0, drawn = -1, lastTxt = '', inView = false;
  const label = (qq: number) => {
    if (qq < Q.glide[0]) return 'Block H · Chattogram · scroll to walk the yard';
    if (qq < Q.rise[0] + 0.02) return 'Block H · Chattogram · the partners’ aisle';
    if (qq < Q.drift + 0.02) return 'From the air · our partners’ boxes across the yard';
    if (qq < Q.focus + 0.06) return 'Block H · the cargo we clear, waiting for the ship';
    return 'What we clear · ready to open';
  };
  const frame = () => {
    raf = 0;
    // (round 19: 0.14 of the way each 60th of a second, by the clock: a phone drawing 10 a second fell a second behind the page)
    const now = performance.now(), dt = on ? Math.min(250, now - on) : 1000 / 60;
    on = now;
    q += (qT - q) * (1 - Math.exp(-dt * 0.00905));
    if (Math.abs(qT - q) < 0.00002) q = qT;                                             // a tenth of a px of scroll (at 2 px, starts went in steps and stops ended with a snap)
    hv = now / 1000;
    const c = camAt(q);
    // the partners: lit as the drone passes them in the aisle
    const gA = smooth(span(q, Q.glide[0], Q.glide[0] + 0.025)) * (1 - smooth(span(q, Q.rise[0], Q.rise[0] + 0.03)));
    const gT = smooth(span(q, Q.top - 0.035, Q.top - 0.005)) * (1 - smooth(span(q, Q.drift + 0.025, Q.focus - 0.03)));
    const fx = c.x - 640, best: Record<string, [Spot, number] | null> = { '1': null, '-1': null };
    for (const s of spots) {
      const f = gA * (1 - smooth(Math.abs(s.x - fx) / 340));
      glow[s.i] = f;
      if (f > (best[String(s.side)]?.[1] ?? 0)) best[String(s.side)] = [s, f];
    }
    // (round 19: at the flight's end the picture stands still while it fades over the ship: drawn once, then only shown)
    if (ready && !(q >= Q.end && drawn >= Q.end)) { render(c, q, 0.45 * smooth(span(q, Q.drift + 0.01, Q.focus - 0.01))); drawn = q; }
    const tagIn = smooth(span(q, 0.05, 0.075));                                         // once the heading has gone
    const r0 = tagOn(tags[0], best['1']?.[0] ?? null, (best['1']?.[1] ?? 0) * tagIn);
    tagOn(tags[1], best['-1']?.[0] ?? null, (best['-1']?.[1] ?? 0) * tagIn, r0);
    // from the air, a pin with each partner's mark on one of their boxes, one after another
    pinEls.forEach((el, k) => {
      const a = gT * smooth(span(q, Q.top - 0.035 + 0.0022 * k, Q.top - 0.012 + 0.0022 * k)), p = pinAt[k];
      const pt = a > 0.01 && p ? project(p[0], p[1] - 2, p[2]) : null;
      if (!pt || !pinWH[k][0] || pt[0] < pinWH[k][0] / 2 + 6 || pt[0] > sw - pinWH[k][0] / 2 - 6 || pt[1] < pinWH[k][1] + 18 || pt[1] > sh2) { air.gone(el); return; }
      el.style.transform = `translate(${(pt[0] - pinWH[k][0] / 2).toFixed(1)}px,${(pt[1] - pinWH[k][1] - 16).toFixed(1)}px)`;
      el.style.opacity = a.toFixed(3); el.style.visibility = 'visible'; delete el.dataset.faint;
    });
    // the yard from the air: the claim glows across the top of the frame, over the quay apron (round 13: there is no
    // band of water any more)
    const ga = gT * smooth(span(q, Q.top - 0.012, Q.top + 0.01));
    if (ga > 0.01) { sizeGlow(); glowEl.style.opacity = ga.toFixed(3); glowEl.style.visibility = 'visible'; delete glowEl.dataset.faint; } else air.gone(glowEl);
    const tw = smooth(span(q, 0.05, 0.085)) * (1 - smooth(span(q, Q.rise[0] + 0.005, Q.rise[0] + 0.035)));
    trust.style.opacity = tw.toFixed(3); trust.style.visibility = tw > 0.01 ? 'visible' : 'hidden';
    head.style.opacity = (1 - smooth((q - 0.02) / 0.06)).toFixed(3);
    head.style.visibility = q > 0.08 ? 'hidden' : '';
    // the products' boxes come down onto the block one after another, then each onto its tile
    load.forEach((el, i) => {
      const d = span(q, 0.665 + 0.022 * i, 0.755 + 0.022 * i), a = PB[i] ? smooth(d / 0.35) : 0;
      if (a <= 0) { if (el.style.opacity !== '0') el.style.opacity = '0'; return; }
      const up = 620 * (1 - d) ** 3, k = (P * (c.zoom ?? 1)) / (-c.y + PLANE - up), w = L * k;
      const x = sw / 2 + (PB[i][0] + L / 2 - c.x) * k - w / 2, y = sh2 / 2 + (PB[i][1] + W / 2 - c.z) * k - w / 10;
      // drawn at its size on the tile and scaled, so it lands pixel for pixel
      el.style.width = `${(L * END.s).toFixed(2)}px`; el.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) scale(${(k / END.s).toFixed(5)})`;
      // its walls below the roof, as far as they show from here (a box stands under its own roof, nearer the middle)
      const r = (-c.y + PLANE - up) / (-c.y + PLANE - up + H), e = (v: number, m: number) => (m + (v - m) * r - v) * (END.s / k);
      const x0 = e(x, sw / 2), x1 = e(x + w, sw / 2), y0 = e(y, sh2 / 2), y1 = e(y + w / 5, sh2 / 2), W1 = L * END.s, H1 = W1 / 5, F = 80;
      const pt = (px: number, py: number) => `${(px + F).toFixed(1)}px ${(py + F).toFixed(1)}px`;
      const left = x0 < 0, up1 = y0 < 0, sx = left ? 0 : W1, sy = up1 ? 0 : H1;         // the roof's corner nearest the middle
      (el.firstChild as HTMLElement).style.clipPath = `polygon(${pt(sx, H1 - sy)},${pt(sx + (left ? x0 : x1), H1 - sy + (up1 ? y1 : y0))},${pt(sx + (left ? x0 : x1), sy + (up1 ? y0 : y1))},${pt(W1 - sx + (left ? x1 : x0), sy + (up1 ? y0 : y1))},${pt(W1 - sx, sy)},${pt(sx, sy)})`;
      el.style.opacity = a.toFixed(3);
    });
    // fade only once the drone is over the boxes (a fast scroll can outrun the easing)
    const left = 1 - smooth(o) * smooth((q - 0.93) / 0.03);
    stage.style.opacity = left.toFixed(3); stage.style.visibility = left < 0.002 ? 'hidden' : '';
    root.classList.toggle('is-out', o > 0.02);
    const t = label(q);
    if (t !== lastTxt) { lastTxt = t; read.textContent = t; }
    // in the aisle the drone hovers: keep drawing while it is on screen
    if (q !== qT || (inView && q < Q.rise[0])) raf = requestAnimationFrame(frame); else on = 0;
  };
  const readScroll = () => {
    const past = (parseFloat(getComputedStyle(stage).top) || 0) - track.getBoundingClientRect().top, len = LEN * innerHeight;
    qT = paced(clamp(past / len)); o = clamp((past - len) / WIN);
  };
  /* the page's steps (steps.ts): option 1's */
  // (round 16: each stop waits for the photographs on the way to it)
  const has = (ks: string) => () => ready && [...ks].every((k) => texs.has(k) || lost.has(k));
  const stopsAt = () => {
    const base = scrollY + track.getBoundingClientRect().top - (parseFloat(getComputedStyle(stage).top) || 0), len = LEN * innerHeight, at = (qq: number) => base + qq * len;
    return [{ y: at(0), need: () => true }, { y: at(bayQ(0)), dur: 1.5, need: has('ab') }, { y: at(QB), dur: 1.3, need: has('abm') }, { y: at(QC), dur: 3.7, need: has('bmc') },
      { y: at(Q_AIR), ch: 'partners', dur: CLIMB, need: has('cgde') }];
  };
  addStops('partners', stopsAt, { el: root, ready: has(ORDER.join('')), stages: () => [stage], glow: () => (q > Q.top - 0.02 ? glowEl : q < 0.05 ? head.querySelector<HTMLElement>('h2') : null) });
  const snap = () => { readScroll(); q = qT; kick(); };
  addEventListener(JUMP, () => { if (inView) snap(); });
  const kick = (still = false) => { if (!still) drawn = -1; if (!inView) return; readScroll(); if (!raf) raf = requestAnimationFrame(frame); };

  root.classList.add('is-gl', 'is-live');
  new MutationObserver(() => { const n = html.dataset.theme === 'dark'; if (n !== night) { night = n; if (su) dress(); kick(); } }).observe(html, { attributes: true, attributeFilter: ['data-theme'] });
  new IntersectionObserver((es) => { inView = es[0].isIntersecting; if (inView) snap(); }).observe(track);
  measure();
  /* the files come while the visitor is still on the hero (its own pictures first: after the page's load event); on a
     data saver or a 2G line only from one screen away (as option 1) */
  const nc = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  const slowNet = !!nc?.saveData || /2g/.test(nc?.effectiveType ?? '');
  const loaded = new Promise<void>((done) => { if (document.readyState === 'complete') done(); else addEventListener('load', () => done(), { once: true }); });
  (slowNet ? whenNear(track, 1) : Promise.race([whenNear(track, 1), whenNear(track, 4).then(() => loaded)])).then(getAll).catch(() => {});
  addEventListener('scroll', () => kick(true), { passive: true });
  let rt = 0;
  addEventListener('resize', () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(() => { measure(); kick(); }); });
  onLowFps(() => { measure(); kick(); });
  let lastMt = '';
  new ResizeObserver(() => {
    measure();
    const mt = suSection?.style.marginTop ?? '';
    if (mt !== lastMt) { lastMt = mt; dispatchEvent(new Event('resize')); }
    kick();
  }).observe(document.body);
  addEventListener('DOMContentLoaded', () => { measure(); kick(); }, { once: true });
  addEventListener('load', () => { measure(); kick(); }, { once: true });
  requestAnimationFrame(() => { measure(); kick(); });
  // review hooks: the flight drawn at q; the state
  (window as unknown as { __vzAt: unknown }).__vzAt = (v: number) => render(camAt(v), v, 0.45 * smooth(span(v, Q.drift + 0.01, Q.focus - 0.01)));
  (window as unknown as { __vz: unknown }).__vz = () => ({ q, qT, o, P, kAir, tall, handin, ready, primed, photos: [...texs.keys()].join(''), cam: camAt(q), keys: KEY, PB, END, GC, verts: N1, gl2: !!gl2 });
}
