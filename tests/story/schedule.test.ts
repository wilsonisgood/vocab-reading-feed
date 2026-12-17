import { describe, expect, it } from "vitest";
import { pickAnims } from "../../src/core/story/schedule";

describe("pickAnims", () => {
  it("keeps the nearest `max` within range", () => {
    const figs = [
      { live: true, dist: 0.9 },
      { live: true, dist: 0.1 },
      { live: true, dist: 0.5 },
      { live: true, dist: 0.3 },
    ];
    expect(pickAnims(figs, 3, 1.3)).toEqual([false, true, true, true]);
  });
  it("drops figures out of range", () => {
    expect(pickAnims([{ live: true, dist: 1.3 }, { live: true, dist: 1.29 }], 3, 1.3)).toEqual([false, true]);
  });
  it("never picks a figure that is not live (hidden tab, section scrolled out of the DOM)", () => {
    const figs = [
      { live: false, dist: 0 },
      { live: true, dist: 0.4 },
    ];
    expect(pickAnims(figs, 1, 1.3)).toEqual([false, true]);
  });
  it("a figure that could not be measured (dist Infinity) gets none", () => {
    expect(pickAnims([{ live: true, dist: Infinity }], 3, 1.3)).toEqual([false]);
  });
  it("max 0 → none", () => {
    expect(pickAnims([{ live: true, dist: 0 }], 0, 1.3)).toEqual([false]);
  });
});
