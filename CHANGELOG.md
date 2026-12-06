# Changelog

格式：每版一節 `## [X.Y.Z] - YYYY-MM-DD`。發版時 GitHub Actions 會把這一節抓成
release notes（見 `.github/workflows/release.yml`），所以標題要一字不差。

## [0.1.0] - 2026-10-14

第一個測試版（BRAT 安裝）。只支援 TED、只用串流。

- 文章瀏覽面板：瀏覽 TED 演講、狀態篩選、收藏；沒有英文逐字稿的演講不列出。
- 勾選後載入成筆記：逐段落附時間戳，附出處與授權（CC BY-NC-ND 4.0）。
- 直接向 TED 串流原音（HLS），閱讀模式跟著段落高亮。
- 懸浮圓鈕播放器：播放／暫停、上／下一段（自動跳過 (Applause) 這類舞台提示）、上／下一篇。
- 自動切換閱讀模式、隱藏屬性區、已讀標記。


## [0.1.6] - 2026-10-18

private store

## [0.1.8] - 2026-11-26

- 閱讀模式最上方加入橫幅：TED 演講圖當背景，疊上標題、講者、日期與長度（圖片只用網址，不下載）。
- 舊的 TED 筆記如果沒有圖片網址，打開時自動向 TED 補抓並寫回筆記。
- 圖片載入失敗（例如離線）時不顯示橫幅，恢復原本的標題。

## [0.1.9] - 2026-12-06

- 文章瀏覽面板加入「IELTS：全部／5／6／7」篩選，列表每一列也會顯示估計的 IELTS 等級。
- 等級依詞彙難度估算（暫定規則，之後會再調整）；比較新的演講和表演類演講沒有等級，選了某個等級時不會列出。
- 等級估算使用的詞表：The CEFR-J Wordlist Version 1.5（Compiled by Yukio Tono, Tokyo University of Foreign Studies）與
  Octanove Vocabulary Profile C1/C2 1.0（Octanove Labs，CC BY-SA 4.0），取自 openlanguageprofiles/olp-en-cefrj。
  插件裡只有每場演講的等級，不含詞表本身。
