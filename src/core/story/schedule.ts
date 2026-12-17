// Which story figures may run element effects (one Pixi app = one WebGL context each). Pure.

export interface AnimCandidate {
  /** In the document and in a visible scroller (a hidden tab or a virtualized-away section is not). */
  live: boolean;
  /** Distance of the figure centre from the scroller centre, in scroller heights. */
  dist: number;
}

/** true for the nearest `max` live figures that are within `within` scroller heights; false for everything else. */
export function pickAnims(figs: readonly AnimCandidate[], max: number, within: number): boolean[] {
  const order = figs
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => f.live && Number.isFinite(f.dist) && f.dist < within)
    .sort((a, b) => a.f.dist - b.f.dist)
    .slice(0, Math.max(0, max));
  const want = figs.map(() => false);
  for (const { i } of order) want[i] = true;
  return want;
}
