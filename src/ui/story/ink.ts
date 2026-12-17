// Ink-wash reveal (ported from story_no1 demo vol1-ink-light.html): ONE shared WebGL context renders the wash,
// the result is copied into each figure's own 2D canvas.
import { clamp01 } from "../../core/story/light";

const VS = "attribute vec2 a;varying vec2 v;void main(){v=vec2((a.x+1.)*.5,(1.-a.y)*.5);gl_Position=vec4(a,0.,1.);}";
const FS = `precision highp float;varying vec2 v;
uniform sampler2D uImg,uMap;uniform float uLine,uColor,uSoft,uOrder;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
void main(){
  vec3 col=texture2D(uImg,v).rgb; vec3 m=texture2D(uMap,v).rgb; float ink=m.r;
  float o=uOrder<.5?m.g:(uOrder<1.5?.82*v.y+.18*m.b:(uOrder<2.5?.82*(1.-v.y)+.18*m.b:m.b));
  o=clamp(o+(n(v*vec2(70.,40.))-.5)*.035,0.,1.);
  float lo=clamp(.45*(1.-ink)+.55*o,0.,1.);
  float inkA=ink*smoothstep(lo-.06,lo,uLine*1.06);
  // 2026-12-17 (user): transparent ground and grey lines instead of paper and black, so it sits on light and dark themes.
  vec3 line=vec3(.55);
  float lineA=inkA*.85;
  float t=uColor*(1.+uSoft);
  float cm=1.-smoothstep(t-uSoft,t,o);
  float front=exp(-pow((o-(t-uSoft*.5))/(uSoft*.5+.006),2.))*(1.-step(.999,uColor));
  vec3 colored=col*(1.-inkA*.35*(1.-uColor))*(1.-.16*front);
  gl_FragColor=vec4(mix(line,colored,cm),mix(lineA,1.,cm));
}`;

const INK = { L: 0.45, soft: 0.08, order: 0 };

interface Gl {
  c: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  U: Record<string, WebGLUniformLocation | null>;
}

let shared: Gl | null | undefined;

/** The shared WebGL context, or null when it cannot be created (then only the light-and-shade remains). */
export function inkGl(): Gl | null {
  if (shared !== undefined) return shared;
  shared = null;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl", { preserveDrawingBuffer: true, antialias: false, premultipliedAlpha: false });
    if (!gl) return null;
    const sh = (t: number, src: string) => {
      const x = gl.createShader(t);
      if (!x) throw new Error("createShader");
      gl.shaderSource(x, src);
      gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) ?? "shader");
      return x;
    };
    const pr = gl.createProgram();
    if (!pr) return null;
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    gl.useProgram(pr);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const al = gl.getAttribLocation(pr, "a");
    gl.enableVertexAttribArray(al);
    gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
    const U: Record<string, WebGLUniformLocation | null> = {};
    for (const k of ["uImg", "uMap", "uLine", "uColor", "uSoft", "uOrder"]) U[k] = gl.getUniformLocation(pr, k);
    gl.uniform1i(U.uImg, 0);
    gl.uniform1i(U.uMap, 1);
    c.addEventListener("webglcontextlost", () => {
      shared = null;
    });
    shared = { c, gl, U };
  } catch {
    shared = null;
  }
  return shared;
}

function tex(gl: WebGLRenderingContext, img: TexImageSource): WebGLTexture {
  const t = gl.createTexture();
  if (!t) throw new Error("createTexture");
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
  return t;
}

/** Per-figure ink state. */
export class InkLayer {
  ready = false;
  failed = false;
  /** Fully coloured: the canvas is hidden. */
  done = false;
  /** Colour progress last drawn (0–1); the element animation starts once it is 1. */
  uColor = 0;
  private key = "";
  private tImg: WebGLTexture | null = null;
  private tMap: WebGLTexture | null = null;
  private readonly ctx: CanvasRenderingContext2D | null;

  constructor(private readonly cv: HTMLCanvasElement) {
    this.ctx = cv.getContext("2d");
  }

  /** Upload both pictures once decoded. Returns false (and marks failed) when the GPU refuses. */
  upload(img: HTMLImageElement, map: HTMLImageElement): boolean {
    const G = inkGl();
    if (!G || !this.ctx) return this.fail();
    try {
      this.tImg = tex(G.gl, img);
      this.tMap = tex(G.gl, map);
      this.ready = true;
      return true;
    } catch {
      return this.fail();
    }
  }

  fail(): false {
    this.failed = true;
    this.release();
    return false;
  }

  /** s = ink progress 0–1. Returns true when the picture is fully coloured (canvas hidden). */
  draw(s: number): boolean {
    if (this.failed) return true;
    const G = inkGl();
    if (!this.ready || !G || !this.ctx || !this.tImg || !this.tMap) return false;
    const uLine = clamp01(s / INK.L);
    const uColor = clamp01((s - 0.8 * INK.L) / (1 - 0.8 * INK.L));
    this.uColor = uColor;
    const cv = this.cv;
    if (uColor >= 0.999) {
      cv.style.display = "none";
      this.key = "";
      this.done = true;
      return true;
    }
    this.done = false;
    cv.style.display = "block";
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.min(2048, Math.round(cv.clientWidth * dpr));
    const h = Math.round((w * cv.clientHeight) / Math.max(1, cv.clientWidth));
    if (!w || !h) return false;
    const key = [w, h, uLine.toFixed(3), uColor.toFixed(3)].join();
    if (key === this.key) return false;
    this.key = key;
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    const { gl, U, c } = G;
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tImg);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tMap);
    gl.uniform1f(U.uLine, uLine);
    gl.uniform1f(U.uColor, uColor);
    gl.uniform1f(U.uSoft, INK.soft);
    gl.uniform1f(U.uOrder, INK.order);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // The wash is transparent where nothing is drawn yet: clear, or earlier frames would show through.
    this.ctx.clearRect(0, 0, w, h);
    this.ctx.drawImage(c, 0, 0);
    return false;
  }

  release(): void {
    const G = shared;
    if (G) {
      if (this.tImg) G.gl.deleteTexture(this.tImg);
      if (this.tMap) G.gl.deleteTexture(this.tMap);
    }
    this.tImg = this.tMap = null;
    this.ready = false;
  }
}
