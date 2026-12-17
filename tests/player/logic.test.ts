import { describe, expect, it } from "vitest";
import { findIndex, followReducer, shouldFollow, showResume, stepIndex, stopTimeFor, type FollowState } from "../../src/services/player/logic";

const times = [
  { line: 0, start: 0.7 },
  { line: 2, start: 16.2 },
  { line: 4, start: 30 },
];

describe("findIndex", () => {
  it("empty table -> -1", () => expect(findIndex([], 5)).toBe(-1));
  it("before first -> -1", () => expect(findIndex(times, 0.5)).toBe(-1));
  it("t == start picks that paragraph", () => {
    expect(findIndex(times, 0.7)).toBe(0);
    expect(findIndex(times, 16.2)).toBe(1);
  });
  it("between picks the earlier", () => expect(findIndex(times, 29.99)).toBe(1));
  it("past the last stays on last", () => expect(findIndex(times, 9999)).toBe(2));
});

describe("stopTimeFor", () => {
  it("next start", () => expect(stopTimeFor(times, 0)).toBe(16.2));
  it("last -> null", () => expect(stopTimeFor(times, 2)).toBeNull());
  it("out of range -> null", () => {
    expect(stopTimeFor(times, -1)).toBeNull();
    expect(stopTimeFor(times, 7)).toBeNull();
  });
});

describe("follow state machine", () => {
  const on: FollowState = { enabled: true, suspended: false };
  it("manual scroll suspends", () => {
    const s = followReducer(on, "userScroll");
    expect(shouldFollow(s)).toBe(false);
    expect(showResume(s)).toBe(true);
  });
  it("resume restores", () => {
    expect(shouldFollow(followReducer(followReducer(on, "userScroll"), "resume"))).toBe(true);
  });
  it("next paragraph restores", () => {
    expect(shouldFollow(followReducer(followReducer(on, "userScroll"), "indexChanged"))).toBe(true);
  });
  it("disabled never follows nor shows resume", () => {
    const off = followReducer(on, "disable");
    expect(shouldFollow(off)).toBe(false);
    expect(showResume(followReducer(off, "userScroll"))).toBe(false);
  });
  it("returns same object when nothing changes", () => {
    expect(followReducer(on, "resume")).toBe(on);
  });
});

describe("stepIndex", () => {
  it("clamps and handles empty / before-first", () => {
    const three = [0, 1, 2].map((i) => ({ line: i, start: i }));
    expect(stepIndex(-1, three, -1)).toBe(0);
    expect(stepIndex(-1, three, 1)).toBe(0);
    expect(stepIndex(0, three, -1)).toBe(0);
    expect(stepIndex(2, three, 1)).toBe(2);
    expect(stepIndex(1, three, 1)).toBe(2);
    expect(stepIndex(0, [], 1)).toBe(-1);
  });
  it("skips cue-only paragraphs", () => {
    const t = [{ line: 0, start: 0, cue: true }, { line: 1, start: 1 }, { line: 2, start: 2, cue: true }, { line: 3, start: 3 }, { line: 4, start: 4, cue: true }];
    expect(stepIndex(-1, t, 1)).toBe(1);
    expect(stepIndex(1, t, 1)).toBe(3);
    expect(stepIndex(3, t, -1)).toBe(1);
    expect(stepIndex(2, t, -1)).toBe(1); // playing through the applause
    expect(stepIndex(2, t, 1)).toBe(3);
    expect(stepIndex(3, t, 1)).toBe(3); // only cues left: stay
    expect(stepIndex(1, t, -1)).toBe(1);
  });
});

describe("untimed paragraphs (start null, METHOD §1.3)", () => {
  const mixed = [
    { line: 1, start: null },
    { line: 3, start: 5 },
    { line: 5, start: null },
    { line: 7, start: 20 },
  ];
  it("findIndex never lands on an untimed paragraph", () => {
    expect(findIndex(mixed, 0)).toBe(-1);
    expect(findIndex(mixed, 5)).toBe(1);
    expect(findIndex(mixed, 19)).toBe(1);
    expect(findIndex(mixed, 25)).toBe(3);
    expect(findIndex([{ line: 0, start: null }], 10)).toBe(-1);
  });
  it("stopTimeFor uses the next timed start", () => {
    expect(stopTimeFor(mixed, 1)).toBe(20);
    expect(stopTimeFor(mixed, 3)).toBeNull();
  });
  it("stepIndex skips untimed paragraphs", () => {
    expect(stepIndex(1, mixed, 1)).toBe(3);
    expect(stepIndex(3, mixed, -1)).toBe(1);
    expect(stepIndex(-1, mixed, 1)).toBe(1);
  });
});
