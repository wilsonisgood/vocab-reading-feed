"""產出插件內建詞表 src/core/vocab/wordLevels.json（書架單字分母用）。

用法：python3 -I pipeline/tools/build_word_levels.py

詞表規則直接取自 ted_level_trial.py（load_wordlists / IRREGULAR / NT / SKIP / EXTRA），TS 端 levels.ts 照同一份資料實作 lemma_level。
輸出：{"0".."5": "空白分隔、排序過的 headword"（A1..C2）, "irregular": {…}, "nt": {…}, "skip": [...], "version": "<sha1 前 10 碼>"}
詞表出處：CEFR-J Wordlist 1.5（東京外國語大學投野由紀夫研究室）、Octanove Vocabulary Profile C1/C2 1.0（CC BY-SA 4.0）。
"""
import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ted_level_trial as t  # noqa: E402  （import 本身不會連網；只用它的詞表規則）

OUT = t.ROOT.parent / "src" / "core" / "vocab" / "wordLevels.json"


def main() -> None:
    wl = t.load_wordlists()
    by_level: dict[str, list[str]] = {str(i): [] for i in range(6)}
    for w, lv in wl.items():
        by_level[str(lv)].append(w)
    body = {k: " ".join(sorted(v)) for k, v in by_level.items()}
    body["irregular"] = dict(sorted(t.IRREGULAR.items()))
    body["nt"] = dict(sorted(t.NT.items()))
    body["skip"] = sorted(t.SKIP)
    body["version"] = hashlib.sha1(json.dumps(body, sort_keys=True).encode()).hexdigest()[:10]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(body, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(wl)} headwords → {OUT} ({OUT.stat().st_size / 1024:.1f} KB)", {k: len(v) for k, v in by_level.items()})


if __name__ == "__main__":
    main()
