import { describe, expect, it, vi } from "vitest";
import { ReadingTracker } from "../../src/services/progress/ReadingTracker";
import { READ_DWELL_MS, READ_IDLE_MS, type NoteProgress } from "../../src/core/types";

function setup() {
  let t = 1_000_000;
  const timers = new Map<number, { at: number; fn: () => void }>();
  let nextId = 1;
  const progress: Record<string, NoteProgress> = {};
  const save = vi.fn();
  const onFinished = vi.fn();
  const onChange = vi.fn();
  const tracker = new ReadingTracker({
    progress: () => progress,
    save,
    onFinished,
    onChange,
    now: () => t,
    setTimer: (fn, ms) => {
      timers.set(nextId, { at: t + ms, fn });
      return nextId++;
    },
    clearTimer: (id) => void timers.delete(id),
  });
  const advance = (ms: number) => {
    t += ms;
    for (const [id, tm] of [...timers]) {
      if (tm.at <= t) {
        timers.delete(id);
        tm.fn();
      }
    }
  };
  return { tracker, progress, save, onFinished, onChange, advance, timers };
}

describe("dwell", () => {
  it("marks after 3s when still visible", () => {
    const s = setup();
    s.tracker.visible("a", 0, 10, () => true);
    s.advance(READ_DWELL_MS - 1);
    expect(s.progress.a).toBeUndefined();
    s.advance(1);
    expect(s.progress.a.read).toBe("0");
  });
  it("hidden before 3s cancels; isStillVisible false does not mark", () => {
    const s = setup();
    s.tracker.visible("a", 0, 10, () => true);
    s.advance(1000);
    s.tracker.hidden("a", 0);
    s.advance(5000);
    expect(s.progress.a).toBeUndefined();
    s.tracker.visible("a", 1, 10, () => false);
    s.advance(READ_DWELL_MS);
    expect(s.progress.a).toBeUndefined();
  });
  it("repeated visible does not reset the timer", () => {
    const s = setup();
    s.tracker.visible("a", 0, 10, () => true);
    s.advance(2000);
    s.tracker.visible("a", 0, 10, () => true);
    expect(s.timers.size).toBe(1);
    s.advance(1000);
    expect(s.progress.a.read).toBe("0");
  });
  it("cancelDwell by path / all", () => {
    const s = setup();
    s.tracker.visible("a", 0, 10, () => true);
    s.tracker.visible("b", 0, 10, () => true);
    s.tracker.cancelDwell("a");
    expect(s.timers.size).toBe(1);
    s.tracker.destroy();
    expect(s.timers.size).toBe(0);
  });
});

describe("tick", () => {
  it("counts viewing only when recently active", () => {
    const s = setup();
    s.tracker.activity();
    s.advance(1000);
    s.tracker.tick("a", null);
    expect(s.progress.a.seconds).toBe(1);
    s.advance(READ_IDLE_MS + 1);
    s.tracker.tick("a", null);
    expect(s.progress.a.seconds).toBe(1);
    s.tracker.activity();
    s.tracker.tick("a", null);
    expect(s.progress.a.seconds).toBe(2);
  });
  it("playing counts even when idle; same note only once", () => {
    const s = setup();
    s.advance(READ_IDLE_MS * 3);
    s.tracker.tick("a", "b");
    expect(s.progress.a).toBeUndefined();
    expect(s.progress.b.seconds).toBe(1);
    s.tracker.activity();
    s.tracker.tick("b", "b");
    expect(s.progress.b.seconds).toBe(2);
  });
  it("a long gap between ticks adds only one second", () => {
    const s = setup();
    s.tracker.activity();
    s.tracker.tick("a", null);
    s.advance(60_000);
    s.tracker.activity();
    s.tracker.tick("a", null);
    expect(s.progress.a.seconds).toBe(2);
  });
});

describe("finish and save", () => {
  it("onFinished fires once, with an immediate save", () => {
    const s = setup();
    for (let i = 0; i < 8; i++) s.tracker.mark("a", i, 10);
    expect(s.onFinished).not.toHaveBeenCalled();
    s.save.mockClear();
    s.tracker.mark("a", 8, 10);
    expect(s.onFinished).toHaveBeenCalledTimes(1);
    expect(s.onFinished).toHaveBeenCalledWith("a");
    expect(s.save).toHaveBeenCalledTimes(1);
    s.tracker.mark("a", 9, 10);
    expect(s.onFinished).toHaveBeenCalledTimes(1);
  });
  it("already finished on load does not fire", () => {
    const s = setup();
    s.progress.a = { read: "0-9", total: 10, furthest: 9, seconds: 0, last: 1 };
    s.tracker.mark("a", 3, 10);
    expect(s.onFinished).not.toHaveBeenCalled();
  });
  it("duplicate mark does not notify", () => {
    const s = setup();
    s.tracker.mark("a", 0, 10);
    s.onChange.mockClear();
    s.tracker.mark("a", 0, 10);
    expect(s.onChange).not.toHaveBeenCalled();
  });
  it("throttles saves to every 15s; flush saves at once", () => {
    const s = setup();
    s.tracker.mark("a", 0, 100);
    expect(s.save).toHaveBeenCalledTimes(1);
    s.advance(1000);
    s.tracker.mark("a", 1, 100);
    expect(s.save).toHaveBeenCalledTimes(1);
    s.advance(15_000);
    s.tracker.mark("a", 2, 100);
    expect(s.save).toHaveBeenCalledTimes(2);
    s.tracker.flush();
    expect(s.save).toHaveBeenCalledTimes(3);
  });
});

describe("rename / remove", () => {
  it("follows renames and removals, saving on change", () => {
    const s = setup();
    s.tracker.mark("dir/a", 0, 10);
    s.save.mockClear();
    s.tracker.rename("dir", "new");
    expect(s.progress["new/a"].read).toBe("0");
    expect(s.save).toHaveBeenCalledTimes(1);
    s.tracker.rename("zzz", "y");
    expect(s.save).toHaveBeenCalledTimes(1);
    s.tracker.remove("new/a");
    expect(s.progress["new/a"]).toBeUndefined();
    expect(s.save).toHaveBeenCalledTimes(2);
  });
});
