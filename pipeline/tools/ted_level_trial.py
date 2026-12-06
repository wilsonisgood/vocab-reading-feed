"""試算：TED 演講能不能按 IELTS 5／6／7（≈ CEFR B1／B2／C1）分級。

用法：
  python3 -I pipeline/tools/ted_level_trial.py fetch [N|all]   抽 N 場（預設 200，seed 固定）或全部抓逐字稿
  python3 -I pipeline/tools/ted_level_trial.py analyze     算指標、印分布、寫 pipeline/data/ted_level_trial.json

- 逐字稿只存在 pipeline/.cache/ted_text/（gitignore；憲法 1：原文不進 repo、不發布）。
- 輸出的 JSON 只有 slug 與數字指標。
- 詞表：pipeline/.cache/wordlists/ 下的 CEFR-J 1.5（A1–B2）與 Octanove C1/C2 1.0。
- 速率 ≤ 1 req/s，中斷後重跑會跳過已抓過的。
"""
import json
import random
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ted_no_transcript import NEXT, fetch  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
LOG = ROOT / "data" / "ted_transcript.jsonl"
TEXT = ROOT / ".cache" / "ted_text"
WL = ROOT / ".cache" / "wordlists"
OUT = ROOT / "data" / "ted_level_trial.json"
BANDS = ROOT.parent / "src" / "core" / "ted" / "ieltsLevels.json"  # 插件內建：只有 slug 與等級


def sample(n: int | None) -> list[str]:
    """n=None → 全部有逐字稿的 talk（ted_transcript.jsonl 裡 ok 的）。"""
    ok = [json.loads(l) for l in LOG.read_text(encoding="utf-8").splitlines()]
    slugs = sorted(r["slug"] for r in ok if r["ok"])
    return slugs if n is None else random.Random(42).sample(slugs, n)


def cmd_fetch(n: int | None) -> None:
    TEXT.mkdir(parents=True, exist_ok=True)
    todo = [s for s in sample(n) if not (TEXT / f"{s}.json").exists()]
    print(f"todo {len(todo)}", flush=True)
    for i, s in enumerate(todo, 1):
        t0 = time.time()
        try:
            m = NEXT.search(fetch(f"https://www.ted.com/talks/{s}"))
            p = json.loads(m.group(1))["props"]["pageProps"]
            vd = p.get("videoData") or {}
            paras = p["transcriptData"]["translation"]["paragraphs"]
            rec = {
                "slug": s,
                "duration": vd.get("duration") or 0,
                "published": (vd.get("publishedAt") or "")[:10],
                "paragraphs": [[{"t": c["time"], "x": c["text"]} for c in para["cues"]] for para in paras],
            }
            (TEXT / f"{s}.json").write_text(json.dumps(rec, ensure_ascii=False), encoding="utf-8")
        except Exception as e:  # noqa: BLE001 — 單篇失敗記下來，繼續下一篇
            print(f"FAIL {s}: {e!r}", flush=True)
        if i % 20 == 0:
            print(f"{i}/{len(todo)}", flush=True)
        time.sleep(max(0.0, 1.0 - (time.time() - t0)))
    print("done", flush=True)


# ---------- 詞表：headword → 最低等級；用規則展開屈折形（沒有 lemmatizer 套件） ----------

LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"]
IRREGULAR = {  # 常見不規則變化 → 原形
    "was": "be", "were": "be", "been": "be", "is": "be", "are": "be", "am": "be", "being": "be",
    "has": "have", "had": "have", "did": "do", "does": "do", "done": "do", "went": "go", "gone": "go",
    "said": "say", "made": "make", "took": "take", "taken": "take", "came": "come", "saw": "see", "seen": "see",
    "knew": "know", "known": "know", "got": "get", "gotten": "get", "gave": "give", "given": "give",
    "found": "find", "thought": "think", "told": "tell", "became": "become", "left": "leave", "felt": "feel",
    "brought": "bring", "began": "begin", "begun": "begin", "kept": "keep", "held": "hold", "wrote": "write",
    "written": "write", "stood": "stand", "heard": "hear", "meant": "mean", "met": "meet", "ran": "run",
    "paid": "pay", "sat": "sit", "spoke": "speak", "spoken": "speak", "led": "lead", "grew": "grow",
    "grown": "grow", "lost": "lose", "fell": "fall", "fallen": "fall", "sent": "send", "built": "build",
    "understood": "understand", "drew": "draw", "drawn": "draw", "broke": "break", "broken": "break",
    "spent": "spend", "rose": "rise", "risen": "rise", "drove": "drive", "driven": "drive", "bought": "buy",
    "wore": "wear", "worn": "wear", "chose": "choose", "chosen": "choose", "sold": "sell", "taught": "teach",
    "caught": "catch", "fought": "fight", "threw": "throw", "thrown": "throw", "ate": "eat", "eaten": "eat",
    "slept": "sleep", "won": "win", "flew": "fly", "flown": "fly", "forgot": "forget", "forgotten": "forget",
    "hid": "hide", "hidden": "hide", "shot": "shoot", "woke": "wake", "woken": "wake", "sang": "sing",
    "sung": "sing", "swam": "swim", "hung": "hang", "dug": "dig", "fed": "feed", "fled": "flee", "lent": "lend",
    "lit": "light", "shook": "shake", "shaken": "shake", "stuck": "stick", "struck": "strike", "sought": "seek",
    "bore": "bear", "born": "bear", "bound": "bind", "laid": "lay", "lain": "lie", "ridden": "ride", "rode": "ride",
    "children": "child", "people": "person", "men": "man", "women": "woman", "feet": "foot", "teeth": "tooth",
    "mice": "mouse", "lives": "life", "wives": "wife", "knives": "knife", "leaves": "leaf", "selves": "self",
    "better": "good", "best": "good", "worse": "bad", "worst": "bad", "more": "much", "most": "much",
    "less": "little", "least": "little", "further": "far", "farther": "far", "data": "data", "media": "media",
    "an": "a", "i": "i", "me": "i", "my": "i", "him": "he", "his": "he", "her": "she", "us": "we", "our": "we",
    "them": "they", "their": "they",
}
NT = {"can": "can", "won": "will", "ain": "be", "shan": "shall"}
SKIP = {"th", "st", "nd", "rd", "ve", "ll", "re"}  # 20th、U.S. 之類拆出來的碎片
EXTRA = {"oh": 0, "okay": 0, "ok": 0, "yeah": 0, "hey": 0, "um": 0, "uh": 0, "zero": 0,
         "cannot": 0, "shown": 1, "according": 1}  # 詞表沒收但明顯是低階的字


def load_wordlists() -> dict[str, int]:
    import csv
    best: dict[str, int] = {}
    for f in ("cefrj-vocabulary-profile-1.5.csv", "octanove-vocabulary-profile-c1c2-1.0.csv"):
        with (WL / f).open(encoding="utf-8") as fh:
            for row in csv.DictReader(fh):
                lv = LEVELS.index(row["CEFR"].strip()) if row["CEFR"].strip() in LEVELS else None
                if lv is None:
                    continue
                for hw in row["headword"].split("/"):
                    hw = hw.strip().lower()
                    if hw and " " not in hw:
                        best[hw] = min(best.get(hw, 9), lv)
    for w, lv in EXTRA.items():
        best.setdefault(w, lv)
    return best


def lemma_level(w: str, wl: dict[str, int]) -> int | None:
    """w 已小寫。回傳 0..5（A1..C2），不在詞表 → None。"""
    if w in wl:
        return wl[w]
    if w in IRREGULAR and IRREGULAR[w] in wl:
        return wl[IRREGULAR[w]]
    cands = []
    for suf, reps in (("ies", ["y"]), ("ied", ["y"]), ("ier", ["y"]), ("iest", ["y"]), ("ily", ["y"]),
                      ("es", ["", "e"]), ("s", [""]), ("ed", ["", "e"]), ("ing", ["", "e"]),
                      ("er", ["", "e"]), ("est", ["", "e"]), ("ly", ["", "le"]), ("ness", [""]),
                      ("ment", [""]), ("ful", [""]), ("less", [""])):
        if w.endswith(suf) and len(w) - len(suf) >= 2:
            stem = w[: -len(suf)]
            for r in reps:
                cands.append(stem + r)
            if len(stem) >= 3 and stem[-1] == stem[-2]:  # stopped → stop
                cands.append(stem[:-1])
    for c in cands:
        if c in wl:
            # 衍生詞（-ness/-ment/-ly…）比原形難一級是常態，但試算階段不加權
            return wl[c]
    return None


TOKEN = re.compile(r"[A-Za-z]+(?:'[A-Za-z]+)?")
SENT_END = re.compile(r"[.?!]+")


def talk_text(rec: dict) -> str:
    text = " ".join(c["x"] for para in rec["paragraphs"] for c in para)
    text = text.replace("’", "'").replace("\n", " ")
    return re.sub(r"\([^)]*\)", " ", text)  # (Laughter) (Applause) 之類舞台提示


def metrics(rec: dict, wl: dict[str, int], offlist: "Counter[str]") -> dict:
    text = talk_text(rec)
    toks = TOKEN.findall(text)
    lower_seen = {t for t in toks if t.islower()}
    counts = [0] * 6
    unknown = proper = 0
    for t in toks:
        base, _, clitic = t.partition("'")
        lw = base.lower()
        if clitic.lower() == "t" and lw.endswith("n"):
            lw = NT.get(lw, lw[:-1])  # don't → do、can't → can、won't → will
        if len(lw) < 2 or lw in SKIP:
            continue
        lv = lemma_level(lw, wl)
        if lv is None:
            if not t[0].islower() and lw not in lower_seen:
                proper += 1  # 只以大寫出現 → 當專有名詞，不計分母
                continue
            unknown += 1
            offlist[lw] += 1
            continue
        counts[lv] += 1
    denom = sum(counts) + unknown
    cum = [sum(counts[: i + 1]) / denom for i in range(6)] if denom else [0] * 6
    cues = [c["t"] for para in rec["paragraphs"] for c in para]
    span_min = (cues[-1] - cues[0]) / 60000 + 0.05 if len(cues) > 1 else rec["duration"] / 60
    sents = [s for s in SENT_END.split(text) if TOKEN.search(s)]
    return {
        "slug": rec["slug"],
        "published": rec["published"],
        "duration": rec["duration"],
        "words": len(toks),
        "wpm": round(len(toks) / span_min, 1) if span_min > 0 else None,
        "sent_len": round(len(toks) / len(sents), 1) if sents else None,
        "cov_A2": round(cum[1], 4),
        "cov_B1": round(cum[2], 4),
        "cov_B2": round(cum[3], 4),
        "cov_C2": round(cum[5], 4),
        "proper": round(proper / len(toks), 4) if toks else 0,
    }


def pct(xs: list[float], p: float) -> float:
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(p * (len(xs) - 1) + 0.5))]


def cmd_analyze() -> None:
    from collections import Counter
    wl = load_wordlists()
    offlist: Counter[str] = Counter()
    rows = [metrics(json.loads(f.read_text(encoding="utf-8")), wl, offlist) for f in sorted(TEXT.glob("*.json"))]
    rows = [r for r in rows if r["words"] >= 100]
    print(f"詞表 {len(wl)} 個字形 · 演講 {len(rows)} 場")
    print(f"{'指標':<10}" + "".join(f"{p:>8}" for p in ("p5", "p25", "p50", "p75", "p95")))
    for k in ("wpm", "sent_len", "cov_A2", "cov_B1", "cov_B2", "cov_C2", "proper"):
        xs = [r[k] for r in rows if r[k] is not None]
        print(f"{k:<10}" + "".join(f"{pct(xs, p):>8.3f}" if k.startswith(("cov", "proper")) else f"{pct(xs, p):>8.1f}"
                                   for p in (0.05, 0.25, 0.5, 0.75, 0.95)))
    print("最常見的詞表外字（檢查屈折規則漏網）:", ", ".join(f"{w}:{n}" for w, n in offlist.most_common(60)))
    OUT.write_text(json.dumps(rows, ensure_ascii=False, indent=0), encoding="utf-8")
    bands: dict[str, list[str]] = {"5": [], "6": [], "7": []}
    skipped = 0
    for r in rows:
        b = band(r)
        if b is None:
            skipped += 1
        else:
            bands[str(b)].append(r["slug"])
    BANDS.write_text(json.dumps({k: sorted(v) for k, v in bands.items()}, indent=0) + "\n", encoding="utf-8")
    print("IELTS:", {k: len(v) for k, v in bands.items()}, f"未分級 {skipped}", f"→ {BANDS.relative_to(ROOT.parent)}")


def band(r: dict) -> int | None:
    """暫定規則（METHOD §3.7，尚未校準）：95% 覆蓋率門檻，只看詞彙；表演類（wpm < 80）不分級。"""
    if r["wpm"] is None or r["wpm"] < 80:
        return None
    if r["cov_B1"] >= 0.95:
        return 5
    if r["cov_B2"] >= 0.95:
        return 6
    return 7


if __name__ == "__main__":
    if sys.argv[1:2] == ["fetch"]:
        arg = sys.argv[2] if len(sys.argv) > 2 else "200"
        cmd_fetch(None if arg == "all" else int(arg))
    elif sys.argv[1:2] == ["analyze"]:
        cmd_analyze()
    else:
        sys.exit(__doc__)
