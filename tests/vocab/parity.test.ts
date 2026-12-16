// Parity with pipeline/tools/ted_level_trial.py: the expected file is produced by that script's rules
// (`python3 -I pipeline/tools/vocab_parity_fixture.py tests/fixtures/vocab/story-ch01.md`). Text: story Ch.1 (the user's own original story).
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { noteLevelWords } from "../../src/core/vocab/levels";

const dir = join(__dirname, "../fixtures/vocab");

describe("noteLevelWords matches the Python level rules", () => {
  it("story Ch.1: same B1–C2 headwords", () => {
    const text = readFileSync(join(dir, "story-ch01.md"), "utf8");
    const expected = JSON.parse(readFileSync(join(dir, "story-ch01.expected.json"), "utf8"));
    expect(noteLevelWords(text)).toEqual(expected);
  });
});
