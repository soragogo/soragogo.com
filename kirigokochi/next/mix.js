// 調合。計算はアプリの Mix.swift、クリームの動きと絵は Cream.swift / Cream.txt と同じ。次のバージョンだけで使う
export const TUBES = [['ash', [1.9, 1.2, .6]], ['matte', [1.7, .75, 1.35]], ['gray', [1.25, 1.2, 1]], ['violet', [2.3, 2.6, .12]], ['brown', [1.1, 1.9, 2.5]], ['beige', [.45, .8, 1]], ['red', [.35, 3.6, 3]], ['pink', [.08, 2.6, .45]], ['orange', [.12, 1.5, 3.2]], ['yellow', [.04, .16, 3]], ['blue', [3.6, 1.35, .12]], ['clear', [0, 0, 0]]];
export const SAMPLES = [['s0', { beige: 50, gray: 30, violet: 10, clear: 30 }, 1], ['s1', { pink: 10, clear: 40, violet: 2 }, 1], ['s2', { violet: 20, pink: 3, clear: 50 }, 1], ['s3', { blue: 50, violet: 30, brown: 20 }, 2], ['s4', { red: 30, violet: 50, gray: 20 }, 2], ['s5', { blue: 10, yellow: 2, clear: 30 }, 1], ['s6', { pink: 10, orange: 5, beige: 10, clear: 15 }, 1], ['s7', { yellow: 10, clear: 15 }, 1]];
export const LIFTS = [.34, .67, 1], BLACK = [.034, .020, .015], POWER = [.5, 1, 2], v3 = f => [f(0), f(1), f(2)];
const W = [.86, .80, .74], G = [2.4, 1.25, .65], cl = (x, a, b) => Math.max(a, Math.min(b, x));
export const lifted = (c, B) => v3(k => Math.max(c[k], W[k] * Math.exp(Math.log(cl(c[k] / W[k], .004, 1)) * Math.pow(1 - B * .97, G[k]))));
export const pigment = c => { const w = lifted(BLACK, 1); return v3(k => 1 - Math.sqrt(Math.min(c[k] / w[k], 1))); };
export const total = p => Object.values(p).reduce((a, b) => a + b, 0);
export const absorb = p => { const n = total(p); return v3(k => n ? TUBES.reduce((s, [id, a]) => s + a[k] * (p[id] || 0), 0) / n : 0); };
export const pass = r => { const a = absorb(r.parts); return v3(k => Math.exp(-a[k] * POWER[r.strength])); };
export const color = r => { const t = pass(r), w = lifted(BLACK, 1); return v3(k => w[k] * t[k]); };
export const onHair = (n, b, t) => { const c = b > 0 ? lifted(n, b) : n; return v3(k => c[k] * t[k]); };
export const same = (a, b) => a.strength === b.strength && TUBES.every(([id]) => (a.parts[id] || 0) * total(b.parts) === (b.parts[id] || 0) * total(a.parts));
const srgb = c => v3(k => { const v = cl(c[k], 0, 1); return 255 * (v <= .0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - .055); });
export const css = c => `rgb(${srgb(c).map(Math.round)})`;
export function advice(r, natural, bleached) { const t = pass(r), a = absorb(r.parts).map(x => x * POWER[r.strength]), two = srgb(onHair(BLACK, .67, t)), three = srgb(onHair(BLACK, 1, t)), meant = (r.parts.yellow || 0) + (r.parts.matte || 0) > 0;
  if (!meant && a[0] > a[2] * 1.15 && a[0] > .35 && two[1] > two[0] - 6 && two[1] > two[2] + 15) return 'greenish'; if (!meant && Math.max(...a) < .8 && three[1] > three[2] + 16 && Math.abs(a[0] - a[2]) < .25 && a[1] < a[2] + .15) return 'yellowish'; return Math.max(...natural) < .12 && bleached < .25 && Math.max(...a) < 1.2 ? 'first' : null; }

const N = 96, H = 2 / N, WALL = .93, X = new Float32Array(N * N), Y = new Float32Array(N * N), FLOOR = new Float32Array(N * N); for (let i = 0; i < N * N; i++) { X[i] = (i % N + .5) / N * 2 - 1; Y[i] = ((i / N | 0) + .5) / N * 2 - 1; const r = Math.max(0, Math.hypot(X[i], Y[i]) - .52); FLOOR[i] = 1.15 * r * r; }
const bulk = t => .23 * Math.pow(t / 60, .55);
/** ボウルの中のクリーム。xyz = 色 × 厚み、w = 厚み */
export class Cream {
  constructor() { this.c = new Float32Array(N * N * 4); this.o = new Float32Array(N * N * 4); this.k = new Float32Array(N * N); this.tenths = 0; this.blend = 1; this.restless = 0; this.head = null; }
  save() { return { c: this.c.slice(), tenths: this.tenths, blend: this.blend }; }
  restore(s) { this.c.set(s.c); this.tenths = s.tenths; this.blend = s.blend; this.head = null; this.restless = 1; }
  clear() { this.c.fill(0); this.tenths = 0; this.blend = 1; this.head = null; this.restless = 1; }
  begin(x, y) { this.head = [x, y, 0]; }
  squeeze(a, mean) { const h = this.head, C = this.c; if (!h) return; const r2 = .01, k = h[2]++, turn = .15 - .11 * Math.abs(1 - k / 32 % 2), cx = h[0] + Math.cos(k * .5) * turn, cy = h[1] + Math.sin(k * .5) * turn, add = bulk(this.tenths + 1) - bulk(this.tenths), dome = i => { const q = 1 - ((X[i] - cx) ** 2 + (Y[i] - cy) ** 2) / r2; return q > 0 ? Math.sqrt(q) : 0; }; this.tenths++; let s = 0; for (let i = 0; i < N * N; i++) s += dome(i); const g = add / (s * H * H); for (let i = 0, o = 0; i < N * N; i++, o += 4) { const d = dome(i) * g; if (d > 0) { C[o] += a[0] * d; C[o + 1] += a[1] * d; C[o + 2] += a[2] * d; C[o + 3] += d; } } this.measure(mean); this.restless = 40; }
  stir(a, b, mean) {
    if (!this.tenths) return; const keep = p => { const l = Math.hypot(...p); return l > .66 ? [p[0] * .66 / l, p[1] * .66 / l] : p; }; a = keep(a); b = keep(b); const wx = b[0] - a[0], wy = b[1] - a[1], L = Math.hypot(wx, wy); if (L < 1e-4) return;
    const C = this.c, O = this.o, n = cl(Math.ceil(L / .05), 1, 8), dx = wx / n, dy = wy / n, l = L / n, ux = wx / L, uy = wy / L, R = .21, top = N - 1, go = Math.min(1, l * 7), at = v => Math.floor((v + 1) / H);
    for (let k = 0; k < n; k++) { const cx = a[0] + dx * (k + .5), cy = a[1] + dy * (k + .5), x0 = Math.max(0, at(cx - 2.2 * R)), x1 = Math.min(top, at(cx + 2.2 * R)), y0 = Math.max(0, at(cy - 2.2 * R)), y1 = Math.min(top, at(cy + 2.2 * R)); let was = 0, now = 0; O.set(C);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * N + x, o = i * 4, px = X[i], py = Y[i], qx = px - cx, qy = py - cy, w = Math.exp(-(qx * qx + qy * qy) / (R * R) * 1.6); was += O[o + 3]; if (w < .01) { now += C[o + 3]; continue; }
        const gx = cl((px - dx * w * 1.35 + 1) / H - .5, 0, top), gy = cl((py - dy * w * 1.35 + 1) / H - .5, 0, top), ix = Math.min(gx | 0, N - 2), iy = Math.min(gy | 0, N - 2), u = gx - ix, v = gy - iy, p = (iy * N + ix) * 4, side = qx * uy - qy * ux, s = side / R, hair = .62 + .38 * Math.sin(side * 62 + Math.sin(side * 23) * 2), m = Math.max(.2, 1 - .5 * Math.exp(-s * s * 3.2) * hair * w * go + .3 * Math.exp(-(((Math.abs(s) - .95) * 3.4) ** 2)) * w * go), t = Math.min(1, w * l * .55), dead = px * px + py * py > WALL * WALL ? 0 : m; let hh = 0;
        for (let e = 3; e >= 0; e--) { let z = ((O[p + e] * (1 - u) + O[p + 4 + e] * u) * (1 - v) + (O[p + N * 4 + e] * (1 - u) + O[p + N * 4 + 4 + e] * u) * v) * dead; if (e === 3) hh = z; else z += (mean[e] * hh - z) * t; C[o + e] = z; } now += hh; }
      if (now > 1e-5) { const g = cl(was / now, .8, 1.25); for (let y = y0; y <= y1; y++) for (let o = (y * N + x0) * 4; o < (y * N + x1 + 1) * 4; o++) C[o] *= g; } const all = 1 - Math.exp(-l * .24); this.even(mean, all); }
    this.measure(mean); if (this.blend > .96) { this.blend = 1; this.even(mean, 1); } this.restless = 50; }
  even(m, t) { const C = this.c; for (let o = 0; o < C.length; o += 4) { const h = C[o + 3]; if (h > 0) for (let e = 0; e < 3; e++) C[o + e] += (m[e] * h - C[o + e]) * t; } }
  measure(m) { const C = this.c; let s = 0, n = 0; for (let o = 0; o < C.length; o += 4) { const h = C[o + 3]; if (h > .004) { s += Math.min(1, Math.max(Math.abs(C[o] / h - m[0]), Math.abs(C[o + 1] / h - m[1]), Math.abs(C[o + 2] / h - m[2])) * 1.6) * h; n += h; } } this.blend = n ? 1 - Math.min(1, s / n * 1.5) : 1; }
  settle() { if (this.restless < 1) return; this.restless--; const C = this.c, K = this.k, hold = .5 + 1.15 * (1 - this.blend) ** 2, up = 1 / (2 * H), hi = i => C[i * 4 + 3] + FLOOR[i];
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; if (C[i * 4 + 3] + C[i * 4 - 1] + C[i * 4 + 7] + C[(i - N) * 4 + 3] + C[(i + N) * 4 + 3] < 1e-5) { K[i] = 0; continue; } const g = Math.hypot(hi(i + 1) - hi(i - 1), hi(i + N) - hi(i - N)) * up; K[i] = g > hold ? 1 - hold / g : 0; }
    const flow = (i, j) => { const k = K[i] + K[j]; if (k < .002) return; const d = hi(i) - hi(j), f = (d > 0 ? i : j) * 4, t = (d > 0 ? j : i) * 4; if (C[f + 3] < 1e-5) return; const g = Math.min(.24, Math.abs(d) * k * .11 / C[f + 3]); for (let e = 0; e < 4; e++) { const m = C[f + e] * g; C[f + e] -= m; C[t + e] += m; } };
    for (let odd = 1; odd < 3; odd++) { for (let y = 1; y < N - 1; y++) for (let x = odd; x < N - 2; x += 2) flow(y * N + x, y * N + x + 1); for (let y = odd; y < N - 2; y += 2) for (let x = 1; x < N - 1; x++) flow(y * N + x, y * N + x + N); } }
}
const fb = new Float32Array(1), ib = new Uint32Array(fb.buffer), half = v => { if (v < 6.2e-5) return 0; fb[0] = v; return ((ib[0] >> 13) - 0x1c000) & 0x7fff; }; // 0以上の数だけ

const CODE = `
struct Look { base:vec4f, brush:vec4f, dip:vec4f } @group(0) @binding(0) var<uniform> l:Look; @group(0) @binding(1) var t:texture_2d<f32>; @group(0) @binding(2) var S:sampler;
struct V { @builtin(position) p:vec4f, @location(0) q:vec2f }
@vertex fn vs(@builtin(vertex_index) i:u32)->V{ let p=vec2f(f32((i<<1u)&2u),f32(i&2u)); var o:V; o.p=vec4f(p*2.-1.,0.,1.); o.q=vec2f(p.x*2.-1.,1.-p.y*2.)*1.18; return o; }
const n=96.;
fn ss(a:f32,b:f32,x:f32)->f32{ let q=clamp((x-a)/(b-a),0.,1.); return q*q*(3.-2.*q); } fn sat(x:f32)->f32{ return clamp(x,0.,1.); }
fn near(p:vec2f)->f32{ return textureSampleLevel(t,S,(p+1.)*.5,0.).w; }
fn field(p:vec2f)->vec4f{ let g=(p+1.)*.5*n-.5; let b=floor(g); let f=g-b; let w0=(1.-f)*(1.-f)*(1.-f)/6.; let w1=(3.*f*f*f-6.*f*f+4.)/6.; let w3=f*f*f/6.; let w2=1.-w0-w1-w3; let a=w0+w1; let c=w2+w3; let u=(b-.5+w1/a)/n; let v=(b+1.5+w3/c)/n;
  return (textureSampleLevel(t,S,u,0.)*a.x+textureSampleLevel(t,S,vec2f(v.x,u.y),0.)*c.x)*a.y+(textureSampleLevel(t,S,vec2f(u.x,v.y),0.)*a.x+textureSampleLevel(t,S,v,0.)*c.x)*c.y; }
fn ggx(N:vec3f,L:vec3f,V:vec3f,a:f32)->f32{ let d=sat(dot(N,normalize(L+V))); let k=d*d*(a*a-1.)+1.; return a*a/(3.14159*k*k); }
fn win(r:vec3f,L:vec3f,w:f32)->f32{ let x=normalize(cross(L,vec3f(0.,1.,.2))); let y=cross(x,L); let c=dot(r,L); if(c<=0.){ return 0.; } let u=abs(vec2f(dot(r,x),dot(r,y))/c); return (1.-ss(w-.04,w+.10,u.x))*(1.-ss(w*.75-.04,w*.75+.10,u.y)); }
fn cap(p:vec2f,a:vec2f,b:vec2f,ra:f32,rb:f32)->f32{ let d=b-a; let h=sat(dot(p-a,d)/dot(d,d)); return length(p-a-d*h)-mix(ra,rb,h); }
@fragment fn fs(i:V)->@location(0) vec4f{
  let p=i.q; let r=length(p); let px=fwidth(r)*1.1; let L=normalize(vec3f(-.48,-.62,.78)); let L2=normalize(vec3f(.7,.35,.6)); let Vw=vec3f(0.,0.,1.);
  let in_=1.-ss(.78,.97,r); let slope=select(0.,ss(.70,.93,r)*(1.-ss(.93,.97,r)),r<.97); let edge=exp(-pow((r-.965)/.022,2.)); let o=p/max(r,1e-4);
  let bn=normalize(vec3f(-o*slope*.95+o*(r-.965)*26.*edge,1.)); let refl=reflect(-Vw,bn);
  var bowl=vec3f(.020,.019,.021)*(.45+.9*sat(dot(bn,L)))+.16*win(refl,L,.34)+.05*win(refl,L2,.3)+.02*pow(1.-bn.z,2.); bowl*=mix(1.,.72,in_);
  let alpha=1.-ss(1.-px,1.+px,r); let drop=.30*(1.-ss(.93,1.16,length(p-vec2f(.02,.06))));
  let c=field(p); let h=c.w; let e=vec2f(1./n,0.); let bp=l.brush.xy; let on=l.brush.z;
  let hx=field(p+e.xy).w-field(p-e.xy).w; let hy=field(p+e.yx).w-field(p-e.yx).w; let N=normalize(vec3f(-hx,-hy,2.*e.x*1.05));
  var sh=0.; for(var k=1;k<=5;k++){ let s=.022*f32(k); sh=max(sh,(near(p+L.xy*s)-h-s*.9*L.z)/(.02+.25*s)); } sh=sat(sh);
  let oc=exp(-9.*sat((near(p+vec2f(.05,0.))+near(p-vec2f(.05,0.))+near(p+vec2f(0.,.05))+near(p-vec2f(0.,.05)))*.25-h)); bowl*=1.-.65*sh;
  let m=ss(.006,.022,h); let alb=l.base.xyz*exp(-c.xyz/max(h,1e-4)*l.base.w);
  let wrap=sat((dot(N,L)+.38)/1.38); let fill=sat(dot(N,L2)*.5+.5); let deep=pow(alb,vec3f(1.25));
  var col=alb*(.98*wrap*mix(1.,.50,sh))+mix(deep,alb,.5)*(.20*fill+.17)*oc; let R=reflect(-Vw,N); let fr=.035+.5*pow(1.-sat(N.z),5.);
  col+=win(R,L,.20)*(.30+fr)*(1.-.8*sh)+ggx(N,L,Vw,.30)*.050*(1.-sh)+win(R,L2,.26)*.05;
  var o3=mix(bowl,col,m)*alpha; var A=alpha;
  let ax=normalize(vec2f(.62,-.78)); let sd=vec2f(-ax.y,ax.x); let w=p-bp; let u=vec2f(dot(w,ax),dot(w,sd)); let q=fwidth(u.x)*1.2;
  if(on>0.){ let shb=cap(p-vec2f(.07,.10),bp+ax*.02,bp+ax*.62,.15,.05); o3*=1.-on*.42*(1.-ss(-.06,.10,shb))*.9;
    let hf=mix(.17,.125,sat(u.x/.26)); let tip=-.05+.018*sin(u.y*70.)+.01*sin(u.y*163.);
    let hair=(1.-ss(-q,q,abs(u.y)-hf))*ss(-q,q,u.x-tip)*(1.-ss(-q,q,u.x-.27)); let f=u.y/hf; var hc=vec3f(.035,.03,.03)*(.7+.5*sin(u.y*260.))+.10*pow(sat(1.-abs(f+.35)*1.6),3.);
    let wet=(1.-ss(.03,.17,u.x+.02*sin(u.y*55.))); let dc=l.base.xyz*exp(-l.dip.xyz*l.base.w); hc=mix(hc,dc*(.62+.35*(1.-f*f))+.22*pow(sat(1.-abs(f+.3)*2.2),4.),wet*l.dip.w); o3=mix(o3,hc,hair); A=max(A,hair);
    let mt=(1.-ss(-q,q,abs(u.y)-.128))*ss(-q,q,u.x-.255)*(1.-ss(-q,q,u.x-.355)); let g=u.y/.128; var mc=vec3f(.30,.29,.28)*(.35+.9*exp(-pow((g+.35)*2.6,2.))+.25*exp(-pow((g-.6)*4.,2.))); mc*=1.-.35*(1.-ss(0.,.006,abs(u.x-.305))); o3=mix(o3,mc,mt); A=max(A,mt);
    let hw=mix(.085,.045,ss(.34,.60,u.x)); let hd=(1.-ss(-q,q,abs(u.y)-hw))*ss(-q,q,u.x-.35)*(1.-ss(.90,.98,u.x)); let v=u.y/hw; let wc=vec3f(.030,.026,.026)*(1.1-.4*v*v)+.22*exp(-pow((v+.4)*4.,2.)); o3=mix(o3,wc,hd); A=max(A,hd); }
  A=A+(1.-A)*drop; return vec4f(o3,A); }`;
/** ボウルを描く。髪と同じ GPU を使い、小さな画面にだけ描く */
export class Painter {
  constructor(dev, canvas) { this.dev = dev; const f = navigator.gpu.getPreferredCanvasFormat(), m = dev.createShaderModule({ code: CODE, label: 'cream' }); this.vf = f + '-srgb'; this.ctx = canvas.getContext('webgpu'); this.ctx.configure({ device: dev, format: f, viewFormats: [this.vf], alphaMode: 'premultiplied' }); this.pipe = dev.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format: this.vf }] } });
    this.tex = dev.createTexture({ size: [N, N], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); this.ub = dev.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.h = new Uint16Array(N * N * 4); this.bg = dev.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.ub } }, { binding: 1, resource: this.tex.createView() }, { binding: 2, resource: dev.createSampler({ magFilter: 'linear', minFilter: 'linear' }) }] }); }
  draw(cream, strength, brush, dip) { const C = cream.c, h = this.h, d = this.dev; for (let i = 0; i < h.length; i++) h[i] = half(C[i]); d.queue.writeTexture({ texture: this.tex }, h, { bytesPerRow: N * 8 }, [N, N]); d.queue.writeBuffer(this.ub, 0, new Float32Array([...lifted(BLACK, 1), POWER[strength], ...(brush || [0, 0]), brush ? 1 : 0, 0, ...dip, cream.tenths ? 1 : 0]));
    const e = d.createCommandEncoder(), p = e.beginRenderPass({ colorAttachments: [{ view: this.ctx.getCurrentTexture().createView({ format: this.vf }), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }); p.setPipeline(this.pipe); p.setBindGroup(0, this.bg); p.draw(3); p.end(); d.queue.submit([e.finish()]); }
}
