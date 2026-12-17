/* eslint-disable @typescript-eslint/no-explicit-any */
// Element effects (PixiJS), ported from story_no1 demo vol1-ink-light.html `FX`. One Pixi app per figure, created
// only while the figure is near the viewport (the caller destroys it when far away).
import * as PX from "pixi.js";
import type { FxSpec } from "../../core/story/types";

const VW = 1600;
const VH = 900;
const AR = (a: number, b: number) => a + Math.random() * (b - a);
const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const frac = (x: number) => x - Math.floor(x);
const inR = (r: number[], x: number, y: number) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3];
const hexN = (h: string) => parseInt(h.slice(1), 16);

type C = Record<string, any>;
type Upd = (t: number, dt: number) => void;
interface Env {
  app: PX.Application;
  tex: Record<string, PX.Texture>;
  base: PX.Texture;
  root: PX.Container;
  warp: PX.Container;
  fx: PX.Container;
}

function cvs(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g, w, h);
  return c;
}

function makeTextures(): Record<string, PX.Texture> {
  const T = (s: HTMLCanvasElement) => PX.Texture.from(s);
  return {
    dot: T(cvs(64, 64, (g, w) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, "rgba(255,255,255,1)");
      r.addColorStop(0.35, "rgba(255,255,255,.55)");
      r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r;
      g.fillRect(0, 0, w, w);
    })),
    puff: T(cvs(128, 128, (g, w) => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, "rgba(255,255,255,.55)");
      r.addColorStop(0.5, "rgba(255,255,255,.22)");
      r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r;
      g.fillRect(0, 0, w, w);
    })),
    streak: T(cvs(4, 64, (g, w, h) => {
      const r = g.createLinearGradient(0, 0, 0, h);
      r.addColorStop(0, "rgba(255,255,255,0)");
      r.addColorStop(1, "rgba(255,255,255,1)");
      g.fillStyle = r;
      g.fillRect(0, 0, w, h);
    })),
    leaf: T(cvs(64, 64, (g) => {
      g.translate(32, 34);
      g.fillStyle = "#fff";
      g.beginPath();
      for (let i = 0; i <= 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? 11 : 28;
        g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.fill();
      g.fillRect(-1.5, 8, 3, 20);
    })),
  };
}

// Motion curves (return -1…1 or 0…1)
const MOVES: Record<string, (t: number, P: number, ph: number) => number> = {
  sine: (t, P, ph) => Math.sin(2 * Math.PI * (t / P + ph)),
  hesitate: (t, P, ph) => {
    const s = frac(t / P + ph);
    const v = s < 0.35 ? ease(s / 0.35) : s < 0.55 ? 1 : s < 0.85 ? 1 - ease((s - 0.55) / 0.3) : 0;
    return v + (v > 0 && v < 1 ? 0 : 0.06 * Math.sin(t * 19) * v);
  },
  stroke: (t, P, ph) => {
    const s = frac(t / P + ph);
    return (s < 0.62 ? ease(s / 0.62) : 1 - ease((s - 0.62) / 0.38)) * 2 - 1;
  },
  tremble: (t) => (Math.sin(t * 23) + Math.sin(t * 31.7 + 1) + 0.6 * Math.sin(t * 47 + 2)) / 2.6,
  bid: (t, P, ph) => {
    const s = frac(t / P + ph);
    const v = s < 0.22 ? ease(s / 0.22) : s < 0.72 ? 1 : 1 - ease((s - 0.72) / 0.28);
    return v + 0.04 * Math.sin(t * 9) * (s > 0.22 && s < 0.72 ? 1 : 0);
  },
};

/** Feather weight of a rectangle; the side touching the image edge is not feathered. */
function feather(r: number[], f: number) {
  const [x0, y0, x1, y1] = r;
  const fw = (x1 - x0) * f;
  const fh = (y1 - y0) * f;
  return (x: number, y: number) =>
    (x0 <= 0.001 ? 1 : ss(x0, x0 + fw, x)) *
    (x1 >= 0.999 ? 1 : ss(x1, x1 - fw, x)) *
    (y0 <= 0.001 ? 1 : ss(y0, y0 + fh, y)) *
    (y1 >= 0.999 ? 1 : ss(y1, y1 - fh, y));
}

/** Local warp: a mesh over the region whose UVs get offset, so things in the picture are "pushed"; zero offset at the rim. */
function warpMesh(E: Env, rect: number[], nx: number, ny: number, disp: (x: number, y: number, t: number) => number[]) {
  const [x0, y0, x1, y1] = rect;
  const N = nx * ny;
  const pos = new Float32Array(N * 2);
  const uv0 = new Float32Array(N * 2);
  const idx: number[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = (j * nx + i) * 2;
      const u = x0 + ((x1 - x0) * i) / (nx - 1);
      const v = y0 + ((y1 - y0) * j) / (ny - 1);
      pos[k] = u * VW;
      pos[k + 1] = v * VH;
      uv0[k] = u;
      uv0[k + 1] = v;
      if (i < nx - 1 && j < ny - 1) {
        const a = j * nx + i;
        idx.push(a, a + 1, a + nx, a + 1, a + nx + 1, a + nx);
      }
    }
  }
  const geom = new PX.MeshGeometry({ positions: pos, uvs: uv0.slice(), indices: new Uint32Array(idx) });
  const mesh = new PX.Mesh({ geometry: geom, texture: E.base });
  E.warp.addChild(mesh);
  const ub = geom.getBuffer("aUV") as any;
  return (t: number) => {
    const d = ub.data as Float32Array;
    for (let k = 0; k < N * 2; k += 2) {
      const q = disp(uv0[k], uv0[k + 1], t);
      d[k] = uv0[k] + q[0];
      d[k + 1] = uv0[k + 1] + q[1];
    }
    ub.update();
  };
}

const sprite = (E: Env, name: string): any => new PX.Sprite(E.tex[name]);

/**
 * Every Pixi renderer hangs its scheduler (texture GC) on the global Ticker.system, which then requests a frame
 * forever while any app exists, even when every figure is paused. Pixi is only used here, so Ticker.system runs
 * only while at least one effect ticker does.
 */
let running = 0;
function setRunning(delta: number): void {
  running = Math.max(0, running + delta);
  const sys = PX.Ticker.system;
  sys.autoStart = false;
  if (running > 0 && !sys.started) sys.start();
  else if (running === 0 && sys.started) sys.stop();
}

const FX: Record<string, (c: C, E: Env) => Upd> = {
  rain(c, E) {
    const C0 = new PX.Container();
    const [x0, y0, x1, y1] = (c.r as number[]).map((v, i) => v * (i % 2 ? VH : VW));
    const m = new PX.Graphics().rect(x0, y0, x1 - x0, y1 - y0).fill(0xffffff);
    E.root.addChild(m);
    C0.mask = m;
    E.fx.addChild(C0);
    const ang = ((c.ang || 6) * Math.PI) / 180;
    const L = (c.len || 0.05) * VH;
    const sp = VH * 1.5 * (c.sp || 1);
    const P: any[] = [];
    const reset = (s: any, init?: boolean) => {
      s.x = AR(x0 - L, x1 + L * 0.3);
      s.y = init ? AR(y0, y1 + L) : y0 - AR(0, L * 2);
      s.v = sp * AR(0.8, 1.25);
    };
    for (let i = 0; i < (c.n || 60); i++) {
      const s = sprite(E, "streak");
      s.anchor.set(0.5, 1);
      s.rotation = -ang;
      s.height = L * AR(0.6, 1.25);
      s.width = AR(1.1, 2.4);
      s.alpha = (c.a || 0.3) * AR(0.35, 1);
      s.tint = 0xe4eeff;
      reset(s, true);
      C0.addChild(s);
      P.push(s);
    }
    return (_t, dt) => {
      for (const s of P) {
        s.x += Math.sin(ang) * s.v * dt;
        s.y += Math.cos(ang) * s.v * dt;
        if (s.y - s.height > y1) reset(s);
        if (c.ex) s.visible = !(c.ex as number[][]).some((e) => inR(e, s.x / VW, (s.y - s.height * 0.5) / VH));
      }
    };
  },
  drops(c, E) {
    const [x0, y0, x1, y1] = c.r as number[];
    const P: any[] = [];
    const reset = (s: any) => {
      s.x = AR(x0, x1) * VW;
      s.y = AR(y0, y1 - 0.1) * VH;
      s.v = 0;
      s.wait = AR(0.5, 5);
      s.alpha = 0;
      s.life = 0;
    };
    for (let i = 0; i < (c.n || 8); i++) {
      const s = sprite(E, "dot");
      s.anchor.set(0.5);
      const z = AR(5, 9);
      s.width = z;
      s.height = z * 1.25;
      s.tint = 0xeaf3ff;
      reset(s);
      E.fx.addChild(s);
      P.push(s);
    }
    return (_t, dt) => {
      for (const s of P) {
        s.life += dt;
        s.alpha = Math.min(0.75, s.life * 1.5);
        if (s.wait > 0) {
          s.wait -= dt;
          if (s.wait <= 0) s.v = AR(25, 70);
        } else {
          s.y += s.v * dt;
          s.v *= 1 + dt * 0.4;
          if (Math.random() < dt * 0.6) s.wait = AR(0.3, 1.5);
        }
        if (s.y > y1 * VH) reset(s);
      }
    };
  },
  drips(c, E) {
    const [x0, y0, x1, y1] = c.r as number[];
    const P: any[] = [];
    const reset = (s: any) => {
      s.x = AR(x0, x1) * VW;
      s.y = y0 * VH;
      s.v = 0;
      s.wait = AR(0.3, 3.5);
      s.alpha = 0;
    };
    for (let i = 0; i < (c.n || 5); i++) {
      const s = sprite(E, "dot");
      s.anchor.set(0.5);
      s.width = 4;
      s.height = 8;
      s.tint = 0xf2f8ff;
      reset(s);
      E.fx.addChild(s);
      P.push(s);
    }
    return (_t, dt) => {
      for (const s of P) {
        if (s.wait > 0) {
          s.wait -= dt;
          s.alpha = 0.25 * (1 - s.wait / 3.5);
          continue;
        }
        s.alpha = 0.85;
        s.v += VH * 2.2 * dt;
        s.y += s.v * dt;
        s.height = 8 + s.v * 0.02;
        if (s.y > y1 * VH) reset(s);
      }
    };
  },
  steam(c, E) {
    const P: any[] = [];
    const [ax, ay] = [c.at[0] * VW, c.at[1] * VH];
    const H = (c.h || 0.25) * VH;
    const W = (c.w || 0.02) * VW;
    const n = c.n || 12;
    const spawn = (s: any, age: number) => {
      s.L = AR(2.6, 4.2);
      s.age = age;
      s.ph = AR(0, 6.28);
      s.dr = AR(-0.4, 0.4);
      s.base = AR(0.7, 1.2);
    };
    for (let i = 0; i < n; i++) {
      const s = sprite(E, "puff");
      s.anchor.set(0.5);
      s.blendMode = "screen";
      spawn(s, AR(0, 3.5));
      E.fx.addChild(s);
      P.push(s);
    }
    return (_t, dt) => {
      for (const s of P) {
        s.age += dt;
        if (s.age > s.L) spawn(s, 0);
        const k = s.age / s.L;
        s.x = ax + Math.sin(s.age * 1.4 + s.ph) * W * (0.3 + k * 1.6) + s.dr * W * k * 2;
        s.y = ay - k * H;
        const z = H * 0.22 * s.base * (0.25 + k * 1.1);
        s.width = z;
        s.height = z * 1.15;
        s.alpha = (c.a || 0.3) * Math.sin(Math.PI * Math.min(1, k * 1.15));
      }
    };
  },
  flicker(c, E) {
    const s = sprite(E, "dot");
    s.anchor.set(0.5);
    s.x = c.at[0] * VW;
    s.y = c.at[1] * VH;
    s.width = s.height = (c.rad || 0.15) * VW * 2;
    s.tint = hexN(c.c || "#ffc878");
    s.blendMode = "add";
    E.fx.addChild(s);
    const o = AR(0, 9);
    return (t) => {
      const nz = (Math.sin((t + o) * 7.3) + Math.sin((t + o) * 12.9 + 1) * 0.6 + Math.sin((t + o) * 2.1 + 2) * 0.8) / 2.4;
      s.alpha = (c.a || 0.3) * (0.72 + 0.28 * nz);
      s.scale.set((s.scale.x * (1 + 0.01 * nz)) / (s._z || 1));
      s._z = 1 + 0.01 * nz;
    };
  },
  twinkle(c, E) {
    const P: any[] = [];
    const pts: number[][] =
      c.pts || Array.from({ length: c.n || 10 }, () => [AR(c.r[0], c.r[2]), AR(c.r[1], c.r[3])]);
    for (const [x, y] of pts) {
      const s = sprite(E, "dot");
      s.anchor.set(0.5);
      s.x = x * VW;
      s.y = y * VH;
      s.width = s.height = (c.sz || 0.008) * VW * AR(0.7, 1.3);
      s.tint = hexN(c.c || "#ffe0a0");
      s.blendMode = "add";
      s.w = AR(0.6, 2.2);
      s.ph = AR(0, 6.28);
      E.fx.addChild(s);
      P.push(s);
    }
    return (t) => {
      for (const s of P) s.alpha = (c.a || 0.6) * Math.pow(0.5 + 0.5 * Math.sin(t * s.w + s.ph), 3);
    };
  },
  flash(c, E) {
    const P = (c.pts as number[][]).map(([x, y]) => {
      const s = sprite(E, "dot");
      s.anchor.set(0.5);
      s.x = x * VW;
      s.y = y * VH;
      s.blendMode = "add";
      s.alpha = 0;
      s.next = AR(0.5, c.every || 3.5);
      s.age = -1;
      E.fx.addChild(s);
      return s;
    });
    return (_t, dt) => {
      for (const s of P) {
        s.next -= dt;
        if (s.next <= 0) {
          s.age = 0;
          s.next = AR(0.6, 1.6) * (c.every || 3.5);
        }
        if (s.age >= 0) {
          s.age += dt;
          const k = s.age / 0.32;
          s.alpha = k < 1 ? Math.pow(1 - k, 2) : 0;
          const z = VW * (0.03 + 0.05 * Math.min(1, k * 3));
          s.width = s.height = z;
          if (k >= 1) s.age = -1;
        }
      }
    };
  },
  leaves(c, E) {
    const P: any[] = [];
    const cols = ["#d9662b", "#c9452a", "#e0a33a", "#b8502a", "#9a8f3a"];
    const spawn = (s: any, first: boolean) => {
      s.x = AR(c.s[0], c.s[2]) * VW;
      s.y = AR(c.s[1], c.s[3]) * VH;
      s.end = AR(c.r[1] + (c.r[3] - c.r[1]) * 0.45, c.r[3]) * VH;
      s.vy = AR(28, 55);
      s.ph = AR(0, 6.28);
      s.sw = AR(18, 40);
      s.rs = AR(-2, 2);
      s.fl = AR(2, 4);
      s.wait = first ? AR(0, 6) : AR(1, 5);
      s.alpha = 0;
      s.fade = 1;
      s.tint = hexN(cols[Math.floor(Math.random() * cols.length)]);
      const z = AR(20, 30);
      s.width = s.height = z;
      s.z0 = z;
    };
    for (let i = 0; i < (c.n || 6); i++) {
      const s = sprite(E, "leaf");
      s.anchor.set(0.5);
      spawn(s, true);
      E.fx.addChild(s);
      P.push(s);
    }
    return (t, dt) => {
      for (const s of P) {
        if (s.wait > 0) {
          s.wait -= dt;
          continue;
        }
        if (s.y < s.end) {
          s.y += s.vy * dt;
          s.x += Math.sin(t * 1.3 + s.ph) * s.sw * dt + 12 * dt;
          s.rotation += s.rs * dt;
          s.scale.y = (s.z0 / 64) * Math.cos(t * s.fl + s.ph);
          s.alpha = Math.min(0.95, s.alpha + dt * 2);
        } else {
          s.fade -= dt * 0.5;
          s.alpha = Math.max(0, s.fade) * 0.95;
          if (s.fade <= 0) spawn(s, false);
        }
        if (s.x > c.r[2] * VW) s.alpha *= 0.9;
      }
    };
  },
  dust(c, E) {
    const P: any[] = [];
    const [x0, y0, x1, y1] = c.r as number[];
    for (let i = 0; i < (c.n || 20); i++) {
      const s = sprite(E, "dot");
      s.anchor.set(0.5);
      s.width = s.height = AR(2.5, 5);
      s.tint = 0xfff3d0;
      s.blendMode = "add";
      s.x = AR(x0, x1) * VW;
      s.y = AR(y0, y1) * VH;
      s.ph = AR(0, 6.28);
      s.w = AR(0.5, 1.6);
      s.vx = AR(-4, 6);
      s.vy = AR(-5, 3);
      E.fx.addChild(s);
      P.push(s);
    }
    return (t, dt) => {
      for (const s of P) {
        s.x += (s.vx + Math.sin(t * 0.7 + s.ph) * 5) * dt;
        s.y += (s.vy + Math.cos(t * 0.5 + s.ph) * 4) * dt;
        if (s.x < x0 * VW) s.x = x1 * VW;
        if (s.x > x1 * VW) s.x = x0 * VW;
        if (s.y < y0 * VH) s.y = y1 * VH;
        if (s.y > y1 * VH) s.y = y0 * VH;
        s.alpha = 0.55 * Math.pow(0.5 + 0.5 * Math.sin(t * s.w + s.ph), 2);
      }
    };
  },
  bubbles(c, E) {
    const P: any[] = [];
    const [x0, y0, x1, y1] = c.r as number[];
    const reset = (s: any, init?: boolean) => {
      s.x = AR(x0, x1) * VW;
      s.y = init ? AR(y0, y1) * VH : y1 * VH;
      s.v = AR(10, 22);
    };
    for (let i = 0; i < (c.n || 8); i++) {
      const s = sprite(E, "dot");
      s.anchor.set(0.5);
      s.width = s.height = AR(2, 3.5);
      s.tint = 0xfffbe8;
      s.blendMode = "add";
      reset(s, true);
      E.fx.addChild(s);
      P.push(s);
    }
    return (t, dt) => {
      for (const s of P) {
        s.y -= s.v * dt;
        s.x += Math.sin(t * 6 + s.v) * 3 * dt;
        s.alpha = 0.9 * ss(y0 * VH, y0 * VH + 6, s.y);
        if (s.y < y0 * VH) reset(s);
      }
    };
  },
  fog(c, E) {
    const s = sprite(E, "puff");
    s.anchor.set(0.5);
    s.x = c.at[0] * VW;
    s.y = c.at[1] * VH;
    s.width = s.height = (c.rad || 0.06) * VW * 2;
    s.tint = 0xe8f0ff;
    s.blendMode = "screen";
    E.fx.addChild(s);
    return (t) => {
      const k = 0.5 + 0.5 * Math.sin((2 * Math.PI * t) / (c.per || 4.5));
      s.alpha = (c.a || 0.3) * (0.35 + 0.65 * k);
      s.scale.set((s.scale.x * (0.94 + 0.08 * k)) / (s._z || 1));
      s._z = 0.94 + 0.08 * k;
    };
  },
  nudge(c, E) {
    const w = feather(c.r, c.fe || 0.35);
    const mv = MOVES[c.mode || "sine"] ?? MOVES.sine;
    const [ax, ay] = c.amp as number[];
    const P = c.per || 3;
    const ph = c.ph || 0;
    let m = 0;
    const upd = warpMesh(E, c.r, 22, 22, (x, y) => {
      const k = w(x, y) * m;
      return [-ax * k, -ay * k];
    });
    return (t) => {
      m = mv(t, P, ph);
      upd(t);
    };
  },
  sway(c, E) {
    const w = feather(c.r, 0.35);
    const A = c.amp || 0.002;
    const P = c.per || 5;
    let tt = 0;
    const upd = warpMesh(E, c.r, 22, 22, (x, y) => [
      -A * w(x, y) * (Math.sin((2 * Math.PI * tt) / P + y * 9 + x * 4) * 0.7 + Math.sin((2 * Math.PI * tt) / (P * 0.43) + x * 13) * 0.3),
      0,
    ]);
    return (t) => {
      tt = t;
      upd(t);
    };
  },
  blink(c, E) {
    const ups: ((t: number) => void)[] = [];
    let cl = 0;
    let next = AR(0.8, c.every || 4);
    let age = -1;
    let dbl = false;
    for (const [cx, cy, ew, eh] of c.eyes as number[][]) {
      const top = cy - eh / 2;
      const bot = cy + eh / 2;
      ups.push(
        warpMesh(E, [cx - ew, cy - 1.8 * eh, cx + ew, cy + 1.2 * eh], 14, 14, (x, y) => {
          const kx = 1 - ss(ew / 2, ew * 0.95, Math.abs(x - cx));
          const ky = y < top ? ss(top - 1.2 * eh, top, y) : y <= bot ? 1 : 1 - ss(bot, bot + 0.6 * eh, y);
          return [0, -cl * eh * 0.95 * kx * ky];
        }),
      );
    }
    return (t, dt) => {
      next -= dt;
      if (next <= 0 && age < 0) {
        age = 0;
        dbl = Math.random() < 0.2;
        next = AR(0.6, 1.4) * (c.every || 4);
      }
      if (age >= 0) {
        age += dt;
        const D = 0.17;
        cl = age < D ? Math.sin((Math.PI * age) / D) : 0;
        if (age >= D) {
          if (dbl) {
            age = 0;
            dbl = false;
          } else {
            age = -1;
            cl = 0;
          }
        }
      }
      for (const u of ups) u(t);
    };
  },
};

export interface Anim {
  /** Start/stop the ticker, and mirror the picture's CSS filter/transform on the canvas. */
  sync(visible: boolean, filter: string, transform: string): void;
  destroy(): void;
  readonly canvas: HTMLCanvasElement;
}

/**
 * Build the element effects of one figure. Returns null when Pixi cannot start (no WebGL…).
 * `getColor()` is the ink colour progress (1 when there is no ink): effects fade in and warps start once coloured.
 */
export async function createAnim(opts: {
  frame: HTMLElement;
  before: HTMLElement | null;
  img: HTMLImageElement;
  specs: FxSpec[];
  getColor: () => number;
}): Promise<Anim | null> {
  const { frame, before, img, specs, getColor } = opts;
  const cv = document.createElement("canvas");
  cv.className = "rf-story-pxcv";
  frame.insertBefore(cv, before);
  let dead = false;
  let app: PX.Application | null = null;
  try {
    app = new PX.Application();
    await app.init({
      canvas: cv,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
      width: frame.clientWidth || 800,
      height: frame.clientHeight || 450,
      autoStart: false,
      preference: "webgl",
    });
    // No pointer interaction here. Detach Pixi's event system (a capturing document pointermove listener and
    // touch-action: none on the canvas otherwise). Pixi's own destroy() makes the same call.
    app.renderer.events?.setTargetElement(null as unknown as HTMLElement);
    setRunning(0); // init re-armed Ticker.system (SchedulerSystem); stop it again unless an effect is running
    const a = app;
    const E: Env = {
      app: a,
      tex: makeTextures(),
      base: new PX.Texture({ source: new PX.ImageSource({ resource: img, autoGenerateMipmaps: true, scaleMode: "linear", mipmapFilter: "linear" }) }),
      root: new PX.Container(),
      warp: new PX.Container(),
      fx: new PX.Container(),
    };
    E.root.addChild(E.warp, E.fx);
    a.stage.addChild(E.root);
    const ups: Upd[] = [];
    for (const c of specs) {
      const f = FX[c.t];
      if (!f) continue;
      try {
        ups.push(f(c as C, E));
      } catch {
        /* one broken effect must not take the others down */
      }
    }
    let t = 0;
    const fit = () => {
      const w = frame.clientWidth;
      const h = frame.clientHeight;
      if (!w || !h) return;
      if (a.renderer.width !== w || a.renderer.height !== h) a.renderer.resize(w, h);
      E.root.scale.set(w / VW, h / VH);
    };
    a.ticker.add((tk) => {
      const dt = Math.min(0.05, tk.deltaMS / 1000);
      t += dt;
      fit();
      const col = getColor();
      E.root.alpha = ease(col);
      E.warp.visible = col > 0.97; // start moving once the ink has finished
      for (const u of ups) u(t, dt);
    });
    return {
      canvas: cv,
      sync(visible, filter, transform) {
        if (dead) return;
        if (visible && !a.ticker.started) {
          a.ticker.start();
          setRunning(+1);
        }
        if (!visible && a.ticker.started) {
          a.ticker.stop();
          setRunning(-1);
        }
        cv.style.filter = filter;
        cv.style.transform = transform;
      },
      destroy() {
        if (dead) return;
        dead = true;
        try {
          if (a.ticker.started) setRunning(-1);
          a.ticker.stop();
          a.destroy(true, { children: true, texture: true });
        } catch {
          cv.remove();
        }
      },
    };
  } catch {
    try {
      app?.destroy(true);
    } catch {
      /* ignore */
    }
    cv.remove();
    return null;
  }
}
