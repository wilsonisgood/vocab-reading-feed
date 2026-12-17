#!/usr/bin/env python3
"""Expected B1–C2 headwords for tests/vocab/parity.test.ts, using ted_level_trial.py's rules.

用法（在 repo 根目錄）：python3 -I pipeline/tools/vocab_parity_fixture.py tests/fixtures/vocab/story-ch01.md > tests/fixtures/vocab/story-ch01.expected.json
只看正文（frontmatter 與 Source 行之間），去掉 %%…%% 標記與括號舞台提示。
"""
import json, re, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ted_level_trial as t  # noqa: E402

SUFFIXES = (("ies", ["y"]), ("ied", ["y"]), ("ier", ["y"]), ("iest", ["y"]), ("ily", ["y"]),
            ("es", ["", "e"]), ("s", [""]), ("ed", ["", "e"]), ("ing", ["", "e"]),
            ("er", ["", "e"]), ("est", ["", "e"]), ("ly", ["", "le"]), ("ness", [""]),
            ("ment", [""]), ("ful", [""]), ("less", [""]))  # same order as t.lemma_level()


def headword(w, wl):
    if w in wl:
        return w
    if w in t.IRREGULAR and t.IRREGULAR[w] in wl:
        return t.IRREGULAR[w]
    for suf, reps in SUFFIXES:
        if w.endswith(suf) and len(w) - len(suf) >= 2:
            stem = w[: -len(suf)]
            cands = [stem + r for r in reps] + ([stem[:-1]] if len(stem) >= 3 and stem[-1] == stem[-2] else [])
            for c in cands:
                if c in wl:
                    return c
    return None


def main():
    wl = t.load_wordlists()
    text = open(sys.argv[1], encoding="utf-8").read().split("\n---\n")[1]
    text = re.sub(r"%%.*?%%", " ", text).replace("’", "'")
    text = re.sub(r"\([^)]*\)", " ", text)
    levels = ["B1", "B2", "C1", "C2"]
    out = {l: set() for l in levels}
    for tok in t.TOKEN.findall(text):
        base, _, cl = tok.partition("'")
        lw = base.lower()
        if cl.lower() == "t" and lw.endswith("n"):
            lw = t.NT.get(lw, lw[:-1])
        if len(lw) < 2 or lw in t.SKIP:
            continue
        hw = headword(lw, wl)
        if hw is not None and wl[hw] >= 2:
            out[levels[wl[hw] - 2]].add(hw)
    print(json.dumps({l: sorted(out[l]) for l in levels}, indent=1))


if __name__ == "__main__":
    main()
