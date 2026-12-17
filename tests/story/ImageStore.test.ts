import { describe, expect, it } from "vitest";
import type { HttpPort } from "../../src/core/ports";
import { ImageStore, hashUrl, type BinaryFile } from "../../src/services/story/ImageStore";

const SECRET = "https://h.example/b/images.json?key=SECRET123";
const goodJson = JSON.stringify({ v: 1, chapters: { "1": [{ key: "a", after: 0, src: "a.webp", maps: null, alt: "", motion: { preset: "spotlight" }, anim: null, ink: null }] } });

function setup(responses: Record<string, string | number[] | null>) {
  const calls: string[] = [];
  const mem = new Map<string, ArrayBuffer>();
  const http: HttpPort = {
    async request(req) {
      calls.push(req.url);
      const r = responses[req.url];
      return typeof r === "string" ? { status: 200, text: r } : { status: 404, text: "" };
    },
    async requestBinary(url) {
      calls.push(url);
      const r = responses[url];
      return Array.isArray(r) ? { status: 200, data: new Uint8Array(r).buffer as ArrayBuffer } : { status: 404, data: new ArrayBuffer(0) };
    },
  };
  const files: BinaryFile = {
    async read(p) { return mem.get(p) ?? null; },
    async write(p, d) { mem.set(p, d); },
  };
  return { store: new ImageStore(http, files, "cache"), calls, mem, responses };
}

describe("ImageStore.getBytes", () => {
  it("downloads once, then serves from cache", async () => {
    const { store, calls } = setup({ "https://h/x.webp?k=1": [1, 2, 3] });
    expect(new Uint8Array((await store.getBytes("https://h/x.webp?k=1"))!)).toEqual(new Uint8Array([1, 2, 3]));
    expect(await store.getBytes("https://h/x.webp?k=1")).not.toBeNull();
    expect(calls).toHaveLength(1);
  });
  it("null on 404, nothing cached", async () => {
    const { store, mem } = setup({});
    expect(await store.getBytes("https://h/none")).toBeNull();
    expect(mem.size).toBe(0);
  });
  it("file names never contain the URL", async () => {
    const { store, mem } = setup({ "https://h/x.webp?pw=SECRET": [9] });
    await store.getBytes("https://h/x.webp?pw=SECRET");
    const names = [...mem.keys()].join("|");
    expect(names).not.toMatch(/SECRET|h\/x|webp/);
    expect(names).toContain(hashUrl("https://h/x.webp?pw=SECRET"));
  });
});

describe("ImageStore.loadManifest", () => {
  it("no cache: waits for network, caches", async () => {
    const { store, calls, mem } = setup({ [SECRET]: goodJson });
    const f = await store.loadManifest(SECRET);
    expect(f?.chapters["1"][0].key).toBe("a");
    expect(calls).toHaveLength(1);
    expect([...mem.keys()].join()).not.toMatch(/SECRET/);
  });
  it("cache first, then refreshes in background and updates the cache", async () => {
    const { store, calls, responses } = setup({ [SECRET]: goodJson });
    await store.loadManifest(SECRET);
    const newer = goodJson.replace('"key":"a"', '"key":"b"');
    responses[SECRET] = newer;
    const f = await store.loadManifest(SECRET); // returns the old cached one
    expect(f?.chapters["1"][0].key).toBe("a");
    await store.whenIdle();
    expect(calls).toHaveLength(2);
    const g = await store.loadManifest(SECRET);
    expect(g?.chapters["1"][0].key).toBe("b");
    await store.whenIdle();
  });
  it("offline with cache still works", async () => {
    const { store, responses } = setup({ [SECRET]: goodJson });
    await store.loadManifest(SECRET);
    delete responses[SECRET];
    expect(await store.loadManifest(SECRET)).not.toBeNull();
    await store.whenIdle();
  });
  it("bad JSON → null, and a bad refresh does not overwrite the cache", async () => {
    const a = setup({ [SECRET]: "{not json" });
    expect(await a.store.loadManifest(SECRET)).toBeNull();
    expect(a.mem.size).toBe(0);
    const b = setup({ [SECRET]: goodJson });
    await b.store.loadManifest(SECRET);
    b.responses[SECRET] = "garbage";
    await b.store.loadManifest(SECRET);
    await b.store.whenIdle();
    expect(await b.store.loadManifest(SECRET)).not.toBeNull();
  });
  it("wrong version → null", async () => {
    const { store } = setup({ [SECRET]: JSON.stringify({ v: 2, chapters: {} }) });
    expect(await store.loadManifest(SECRET)).toBeNull();
  });
});

describe("hashUrl", () => {
  it("is stable, 16 hex, differs per url", () => {
    expect(hashUrl("a")).toMatch(/^[0-9a-f]{16}$/);
    expect(hashUrl("a")).toBe(hashUrl("a"));
    expect(hashUrl("a")).not.toBe(hashUrl("b"));
  });
});
