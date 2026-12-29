// A small WebGL2 sphere renderer. Each atom is a flat quad that the fragment
// shader turns into a lit sphere with true depth, so thousands of atoms stay
// smooth without a 3D library.

export interface StructureData {
  id: string; scale: number; coarse: boolean; chains: string[]; count: number; radius: number;
  pos: string; kind: string; chain: string; exposure: string;
  trace: { count: number; pos: string; chain: string; breaks: string };
}
export type Mode = 'atoms' | 'backbone';
type RGB = [number, number, number];

const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
// One base colour per chain. Atoms within a chain are small steps lighter or
// darker, so the element pattern shows without blurring where a chain ends.
export const BASES: Record<string, string> = {
  blue: '#3d86ff', amber: '#ffb020', green: '#2fc47c', rose: '#ff4f7b', violet: '#a274ff',
  cyan: '#25cfe0', orange: '#ff7d3b', lime: '#bfdc3a', ice: '#aec3df', ligand: '#ffffff',
};
/** Order used when a structure does not name a colour for a chain. */
export const CYCLE = ['blue', 'amber', 'green', 'violet', 'orange', 'cyan', 'lime'];
const mix = (a: RGB, b: RGB, t: number) => a.map((q, i) => Math.round(q + (b[i] - q) * t)) as RGB;
// carbon, nitrogen, oxygen, sulfur, phosphorus, ligand or metal
const shades = (name: string): RGB[] => {
  const c = hex(BASES[name] ?? BASES.ice), dark = hex('#051a33'), light = hex('#ffffff');
  return [c, mix(c, dark, 0.26), mix(c, light, 0.24), mix(c, light, 0.5), mix(c, dark, 0.26), hex(BASES.ligand)];
};
const PALETTES = Object.fromEntries(Object.keys(BASES).map((k) => [k, shades(k)]));
const RADII = [1.7, 1.6, 1.55, 1.85, 1.85, 1.75];

const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const int16 = (s: string) => new Int16Array(bytes(s).buffer);

const VERT = `#version 300 es
in vec2 corner; in vec3 pos; in float rad; in vec4 col;
uniform mat3 rot; uniform vec2 view; uniform float zoom; uniform float depth;
out vec2 uv; out vec4 vCol; out float vZ; out float vR;
void main(){
  vec3 p = rot * pos;
  uv = corner * 1.06; vCol = col; vZ = p.z / depth; vR = rad / depth;
  gl_Position = vec4((p.xy + uv * rad) * zoom / view, -vZ * .5, 1.);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec2 uv; in vec4 vCol; in float vZ; in float vR;
out vec4 frag;
void main(){
  float d = length(uv);
  float edge = fwidth(d);
  float a = 1. - smoothstep(1. - edge, 1., d);
  if (a < .02) discard;
  vec3 n = vec3(uv, sqrt(max(0., 1. - d * d)));
  float z = vZ + n.z * vR;
  gl_FragDepth = .5 - z * .25;
  vec3 key = normalize(vec3(-.45, .62, .72));
  float dif = max(0., dot(n, key));
  float wrap = .5 + .5 * dot(n, normalize(vec3(.7, -.35, .5)));
  float spec = pow(max(0., dot(n, normalize(key + vec3(0., 0., 1.)))), 38.);
  float fog = smoothstep(-1.05, .75, z);
  float open = mix(.42, 1.08, smoothstep(.05, .8, vCol.a));
  vec3 c = pow(vCol.rgb, vec3(2.2));
  c *= (.10 + .86 * dif + .17 * wrap) * open * mix(.30, 1.06, fog);
  c += vec3(.55, .72, 1.) * spec * .30 * fog;
  c = mix(vec3(.004, .017, .045), c, mix(.55, 1., fog));
  frag = vec4(pow(c, vec3(1. / 2.2)), a);
}`;

type Mat3 = number[]; // column-major
const mul = (a: Mat3, b: Mat3): Mat3 => {
  const o = new Array(9);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++)
    o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
  return o;
};
const rotY = (t: number): Mat3 => [Math.cos(t), 0, -Math.sin(t), 0, 1, 0, Math.sin(t), 0, Math.cos(t)];
const rotX = (t: number): Mat3 => [1, 0, 0, 0, Math.cos(t), Math.sin(t), 0, -Math.sin(t), Math.cos(t)];

export interface MoleculeOptions { zoom?: number; spin?: boolean; tilt?: number; turn?: number; dpr?: number; }

export class Molecule {
  spinning: boolean;
  zoom: number;
  private gl: WebGL2RenderingContext;
  private prog!: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private vao!: WebGLVertexArrayObject;
  private buf!: WebGLBuffer;
  private n = 0;
  private extent = 40;
  private rot: Mat3;
  private home: Mat3;
  private glide = [0, 0]; // radians still to turn and tilt after a button press
  private visible = true;
  private raf = 0;
  private last = 0;
  private data?: StructureData;
  private chainColors: Record<string, string> = {};
  private mode: Mode = 'atoms';
  private observers: { disconnect(): void }[] = [];
  onchange?: () => void;
  onlost?: () => void;
  onrestored?: () => void;

  constructor(private canvas: HTMLCanvasElement, private opt: MoleculeOptions = {}) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.spinning = opt.spin ?? !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.zoom = opt.zoom ?? 1;
    this.home = mul(rotX(opt.tilt ?? 0.18), rotY(opt.turn ?? -0.3));
    this.rot = this.home;
    this.setup();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(this.raf); this.raf = 0; this.onlost?.(); });
    canvas.addEventListener('webglcontextrestored', () => { this.setup(); if (this.data) this.upload(); this.request(); this.onrestored?.(); });
    const ro = new ResizeObserver(() => this.request());
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; if (this.visible) this.request(); });
    io.observe(canvas);
    this.observers.push(ro, io);
    this.bindDrag();
  }

  private setup() {
    const { gl } = this;
    const prog = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'Shader error');
      gl.attachShader(prog, s);
    }
    ['corner', 'pos', 'rad', 'col'].forEach((name, i) => gl.bindAttribLocation(prog, i, name));
    gl.linkProgram(prog);
    this.prog = prog;
    for (const k of ['rot', 'view', 'zoom', 'depth']) this.u[k] = gl.getUniformLocation(prog, k);
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    // 20 bytes per sphere: position (3 floats), radius (1 float), colour + exposure (4 bytes)
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 12); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 20, 16); gl.vertexAttribDivisor(3, 1);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }

  load(data: StructureData, chainColors: Record<string, string> = {}, mode: Mode = 'atoms') {
    this.data = data; this.chainColors = chainColors; this.mode = mode;
    this.rot = this.home; this.glide = [0, 0]; this.zoom = this.opt.zoom ?? 1;
    this.upload();
    this.request();
  }
  setMode(mode: Mode) { this.mode = mode; if (this.data) { this.upload(); this.request(); } }

  private palette(i: number) {
    const name = this.chainColors[this.data!.chains[i]] ?? this.chainColors['*'] ?? 'cycle';
    return PALETTES[name === 'cycle' ? CYCLE[i % CYCLE.length] : name] ?? PALETTES.ice;
  }

  private upload() {
    const d = this.data!;
    this.extent = d.radius + 2;
    const spheres: { p: number[]; r: number; c: RGB; e: number }[] = [];
    if (this.mode === 'atoms') {
      const pos = int16(d.pos), kind = bytes(d.kind), chain = bytes(d.chain), exp = bytes(d.exposure);
      for (let i = 0; i < d.count; i++) spheres.push({
        p: [pos[i * 3] / d.scale, pos[i * 3 + 1] / d.scale, pos[i * 3 + 2] / d.scale],
        r: d.coarse ? (kind[i] === 4 ? 4.6 : 3.4) : RADII[kind[i]],
        c: this.palette(chain[i])[d.coarse ? 0 : kind[i]], e: exp[i],
      });
    } else {
      // A Catmull–Rom curve through the backbone, drawn as closely spaced spheres.
      const pos = int16(d.trace.pos), chain = bytes(d.trace.chain), br = bytes(d.trace.breaks);
      const P = (i: number) => [0, 1, 2].map((k) => pos[i * 3 + k] / d.scale);
      const r = d.coarse ? 1.7 : 0.78;
      const steps = d.coarse ? 5 : 12;
      for (let i = 0; i < d.trace.count; i++) {
        const c = this.palette(chain[i])[0];
        const end = i + 1 >= d.trace.count || br[i + 1];
        if (end) { spheres.push({ p: P(i), r, c, e: 235 }); continue; }
        const p1 = P(i), p2 = P(i + 1);
        const p0 = br[i] ? p1 : P(i - 1);
        const p3 = i + 2 >= d.trace.count || br[i + 2] ? p2 : P(i + 2);
        for (let s = 0; s < steps; s++) {
          const t = s / steps, t2 = t * t, t3 = t2 * t;
          spheres.push({ r, c, e: 235, p: [0, 1, 2].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3)) });
        }
      }
      if (!d.coarse) {
        const pa = int16(d.pos), kind = bytes(d.kind), ch = bytes(d.chain);
        for (let i = 0; i < d.count; i++) if (kind[i] === 5) spheres.push({ p: [0, 1, 2].map((k) => pa[i * 3 + k] / d.scale), r: 1.5, c: this.palette(ch[i])[5], e: 255 });
      }
    }
    this.n = spheres.length;
    const buf = new ArrayBuffer(this.n * 20);
    const f = new Float32Array(buf), u8 = new Uint8Array(buf);
    spheres.forEach((s, i) => { f.set([...s.p, s.r], i * 5); u8.set([...s.c, s.e], i * 20 + 16); });
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buf);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, buf, this.gl.STATIC_DRAW);
  }

  toggle() { this.spinning = !this.spinning; this.request(); this.onchange?.(); }
  turn(deg: number, axis: 0 | 1 = 0) {
    const rad = (deg * Math.PI) / 180;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.rot = mul([rotY, rotX][axis](rad), this.rot);
    else this.glide[axis] += rad;
    this.request();
  }
  get lost() { return this.gl.isContextLost(); }
  setZoom(z: number) { this.zoom = Math.min(3, Math.max(0.6, z)); this.request(); }
  request() { if (!this.raf && !this.gl.isContextLost()) this.raf = requestAnimationFrame((t) => this.frame(t)); }

  private frame(t: number) {
    this.raf = 0;
    const dt = this.last ? Math.min(0.05, (t - this.last) / 1000) : 0;
    this.last = t;
    let moving = false;
    this.glide.forEach((g, axis) => {
      if (!g) return;
      const step = Math.abs(g) < 0.004 ? g : g * Math.min(1, dt * 7);
      this.rot = mul([rotY, rotX][axis](step), this.rot); this.glide[axis] -= step; moving = true;
    });
    if (this.spinning) { this.rot = mul(rotY(dt * 0.22), this.rot); moving = true; }
    this.draw();
    if (moving && this.visible && this.canvas.isConnected) this.request(); else this.last = 0;
  }

  draw() {
    const { gl, canvas } = this;
    const dpr = this.opt.dpr ?? Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.uniformMatrix3fv(this.u.rot, false, this.rot);
    const s = Math.min(w, h);
    gl.uniform2f(this.u.view, w / s, h / s);
    gl.uniform1f(this.u.zoom, this.zoom / this.extent);
    gl.uniform1f(this.u.depth, this.extent);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
  }

  private bindDrag() {
    const c = this.canvas;
    let id = -1, x = 0, y = 0;
    c.addEventListener('pointerdown', (e) => { if (e.button) return; id = e.pointerId; x = e.clientX; y = e.clientY; c.setPointerCapture(id); c.classList.add('grabbing'); });
    c.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const k = 0.008;
      this.rot = mul(mul(rotX((e.clientY - y) * k), rotY((e.clientX - x) * k)), this.rot);
      x = e.clientX; y = e.clientY;
      this.request();
    });
    const end = (e: PointerEvent) => { if (e.pointerId === id) { id = -1; c.classList.remove('grabbing'); } };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }
  destroy() { cancelAnimationFrame(this.raf); this.observers.forEach((o) => o.disconnect()); }
}
