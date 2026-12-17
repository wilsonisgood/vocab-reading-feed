import { describe, expect, it } from "vitest";
import { INK_E, INK_S, PRESETS, at, inkProgress, lightProgress, lightWeight, mixC, presetKeys } from "../../src/core/story/light";

describe("at", () => {
  const keys = PRESETS.night_lamp;
  it("hits the keyframes at 0, .5, 1", () => {
    expect(at(keys, 0).b).toBeCloseTo(keys[0].b);
    expect(at(keys, 0.5).b).toBeCloseTo(keys[1].b);
    expect(at(keys, 1).b).toBeCloseTo(keys[2].b);
    expect(at(keys, 0.5).glow[1]).toBeCloseTo(0.75);
  });
  it("interpolates between (smoothstep midpoint = average)", () => {
    expect(at(keys, 0.25).b).toBeCloseTo((keys[0].b + keys[1].b) / 2);
    expect(at(keys, 0.75).z).toBeCloseTo((keys[1].z + keys[2].z) / 2);
  });
  it("mixes colours", () => {
    expect(mixC("#000000", "#ffffff", 0.5)).toBe("rgb(128,128,128)");
    expect(at(keys, 0).tint[0]).toBe("rgb(20,34,77)");
  });
  it("unknown preset falls back", () => {
    expect(presetKeys("nope")).toBe(PRESETS.spotlight);
  });
});

describe("scroll maths", () => {
  it("ink progress runs INK_S → INK_E", () => {
    expect(inkProgress(1)).toBe(0);
    expect(inkProgress(INK_S)).toBe(0);
    expect(inkProgress((INK_S + INK_E) / 2)).toBeCloseTo(0.5);
    expect(inkProgress(INK_E)).toBe(1);
    expect(inkProgress(0)).toBe(1);
  });
  it("light progress with ink", () => {
    expect(lightProgress(0.9, true)).toBe(0);
    expect(lightProgress(INK_E + 0.02, true)).toBe(0);
    expect(lightProgress(0.35, true)).toBeCloseTo(0.5);
    expect(lightProgress(-0.05, true)).toBe(1);
    expect(lightProgress(-1, true)).toBe(1);
  });
  it("light progress without ink spans the screen", () => {
    expect(lightProgress(1, false)).toBe(0);
    expect(lightProgress(0.5, false)).toBeCloseTo(0.5);
    expect(lightProgress(0, false)).toBe(1);
  });
  it("light weight", () => {
    expect(lightWeight(0.2, false, false, false)).toBe(1);
    expect(lightWeight(0.2, true, false, true)).toBe(1);
    expect(lightWeight(0.2, true, false, false)).toBe(0);
    expect(lightWeight(INK_E + 0.02, true, true, false)).toBe(0);
    expect(lightWeight(INK_E - 0.1, true, true, false)).toBe(1);
    expect(lightWeight(0.0, true, true, false)).toBe(1);
    expect(lightWeight(INK_E - 0.04, true, true, false)).toBeCloseTo(0.5);
  });
});
