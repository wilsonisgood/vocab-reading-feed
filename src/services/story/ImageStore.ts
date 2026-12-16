// Story illustration cache (METHOD §1.3): images.json and image bytes, stored on first sight so they work offline.
// The URLs carry a password, so file names use a hash of the URL — never the URL itself.
import type { HttpPort } from "../../core/ports";
import { parseImagesFile } from "../../core/story/images";
import type { StoryImagesFile } from "../../core/story/types";

export interface BinaryFile {
  /** null when the file does not exist. */
  read(path: string): Promise<ArrayBuffer | null>;
  write(path: string, data: ArrayBuffer): Promise<void>;
}

/** Two FNV-1a passes (different seeds) → 16 hex chars. Not secret-grade; only a stable, URL-free file name. */
export function hashUrl(url: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < url.length; i++) {
    const c = url.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
    b = (b ^ (b >>> 13)) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function parseText(text: string): StoryImagesFile | null {
  try {
    return parseImagesFile(JSON.parse(text));
  } catch {
    return null;
  }
}

export class ImageStore {
  private readonly bytesInFlight = new Map<string, Promise<ArrayBuffer | null>>();
  private readonly background = new Set<Promise<unknown>>();

  constructor(
    private readonly http: HttpPort,
    private readonly files: BinaryFile,
    private readonly cacheDir: string,
  ) {}

  private path(url: string, ext: string): string {
    return `${this.cacheDir.replace(/\/$/, "")}/${hashUrl(url)}.${ext}`;
  }

  /** Resolves when every background manifest refresh has finished (tests, shutdown). */
  async whenIdle(): Promise<void> {
    await Promise.allSettled([...this.background]);
  }

  /** images.json: the cached copy at once (and a background refresh that updates the cache), else the network. */
  async loadManifest(url: string): Promise<StoryImagesFile | null> {
    const p = this.path(url, "json");
    let cached: StoryImagesFile | null = null;
    let cachedText = "";
    try {
      const buf = await this.files.read(p);
      if (buf) {
        cachedText = dec.decode(buf);
        cached = parseText(cachedText);
      }
    } catch {
      cached = null;
    }
    if (cached) {
      const job = this.refresh(url, p, cachedText).finally(() => this.background.delete(job));
      this.background.add(job);
      return cached;
    }
    const text = await this.fetchText(url);
    if (text === null) return null;
    const file = parseText(text);
    if (!file) return null;
    await this.safeWrite(p, enc.encode(text).buffer as ArrayBuffer);
    return file;
  }

  private async fetchText(url: string): Promise<string | null> {
    try {
      const res = await this.http.request({ url });
      return res.status >= 200 && res.status < 300 ? res.text : null;
    } catch {
      return null;
    }
  }

  private async refresh(url: string, p: string, oldText: string): Promise<void> {
    const text = await this.fetchText(url);
    if (text === null || text === oldText || !parseText(text)) return;
    await this.safeWrite(p, enc.encode(text).buffer as ArrayBuffer);
  }

  private async safeWrite(p: string, data: ArrayBuffer): Promise<void> {
    try {
      await this.files.write(p, data);
    } catch {
      /* cache is best effort */
    }
  }

  /** Image bytes: cache first, else download and cache. Null on any failure. */
  getBytes(url: string): Promise<ArrayBuffer | null> {
    const hit = this.bytesInFlight.get(url);
    if (hit) return hit;
    const job = this.loadBytes(url).finally(() => this.bytesInFlight.delete(url));
    this.bytesInFlight.set(url, job);
    return job;
  }

  private async loadBytes(url: string): Promise<ArrayBuffer | null> {
    const p = this.path(url, "bin");
    try {
      const buf = await this.files.read(p);
      if (buf && buf.byteLength > 0) return buf;
    } catch {
      /* fall through to network */
    }
    try {
      const res = await this.http.requestBinary(url);
      if (res.status < 200 || res.status >= 300 || res.data.byteLength === 0) return null;
      await this.safeWrite(p, res.data);
      return res.data;
    } catch {
      return null;
    }
  }
}
