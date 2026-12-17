// Pure player logic (METHOD §3.2, §3.3): no DOM, no obsidian.
import type { ParagraphTime } from "../../core/types";

/**
 * Index of the last timed paragraph with start <= t; -1 before the first one (or for an empty table).
 * Untimed `%%rf:-%%` paragraphs (start null, METHOD §1.3) are never current. Linear: tables are a few
 * hundred rows and may have null gaps, which a binary search cannot skip (METHOD §3.3).
 */
export function findIndex(times: readonly ParagraphTime[], t: number): number {
  let ans = -1;
  for (let i = 0; i < times.length; i++) {
    const s = times[i].start;
    if (s === null) continue;
    if (s > t) break;
    ans = i;
  }
  return ans;
}

/** Where "only this paragraph" mode pauses: next paragraph's start; null for the last (METHOD §3.2). */
export function stopTimeFor(times: readonly ParagraphTime[], index: number): number | null {
  if (index < 0) return null;
  for (let i = index + 1; i < times.length; i++) {
    const s = times[i].start;
    if (s !== null) return s;
  }
  return null;
}

/**
 * Follow-scroll state (METHOD §3.3). `enabled` is the user's switch;
 * `suspended` is set by manual scrolling and cleared by "back to reading
 * position" or by moving on to the next paragraph.
 */
export interface FollowState {
  enabled: boolean;
  suspended: boolean;
}

export type FollowEvent = "userScroll" | "resume" | "indexChanged" | "enable" | "disable";

export function followReducer(s: FollowState, e: FollowEvent): FollowState {
  switch (e) {
    case "userScroll":
      return s.suspended ? s : { ...s, suspended: true };
    case "resume":
    case "indexChanged":
      return s.suspended ? { ...s, suspended: false } : s;
    case "enable":
      return { enabled: true, suspended: false };
    case "disable":
      return { enabled: false, suspended: false };
  }
}

/** Should the view scroll to the active paragraph now? */
export function shouldFollow(s: FollowState): boolean {
  return s.enabled && !s.suspended;
}

/** Show the "back to reading position" button? */
export function showResume(s: FollowState): boolean {
  return s.enabled && s.suspended;
}

/**
 * Paragraph to move to for prev (-1) / next (+1), skipping cue-only paragraphs ("(Applause)") and untimed ones (`%%rf:-%%`);
 * stays put (clamped) when there is none that way; -1 when the table is empty (METHOD §3.1).
 */
export function stepIndex(cur: number, times: readonly ParagraphTime[], dir: -1 | 1): number {
  const n = times.length;
  if (n <= 0) return -1;
  for (let i = cur < 0 ? 0 : cur + dir; i >= 0 && i < n; i += dir) {
    if (!times[i].cue && times[i].start !== null) return i;
  }
  return Math.min(n - 1, Math.max(0, cur));
}
