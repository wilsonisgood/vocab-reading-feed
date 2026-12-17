# METHOD — 合約與規則

<!-- 只放可移植的規則。實測數字進 LEDGER。改 §1 的 md 格式屬於必停點 2：已經載入的筆記會讀不懂。 -->

## 1. 載入後的 md 格式（合約）

```markdown
---
rf-source: ted
rf-id: paul_bloom_ai_and_the_end_of_loneliness
rf-audio: https://hls.ted.com/project_masters/12009/index-f5-a1.m3u8
rf-schema: 2
title: AI and the end of loneliness
speaker: Paul Bloom
published: 2026-09-30
duration: 734
topics: [AI, technology, relationships]
url: https://www.ted.com/talks/paul_bloom_ai_and_the_end_of_loneliness
cover: https://pi.tedcdn.com/r/talkstar-assets.s3.amazonaws.com/production/talks/talk_…/…-embed.jpg
thumbnail: https://pi.tedcdn.com/r/talkstar-assets.s3.amazonaws.com/production/talks/talk_…/…-embed.jpg?w=320
license: "CC BY-NC-ND 4.0 — TED Conferences, LLC"
tags: [reading-feed, ted]
rf-read: 2026-10-14          # 第一次播放任一段時由插件寫入（載入時沒有）
---

## 00:00 I have a couple of questions for…

I have a couple of questions for you -- but they're personal. %%rf:0.70%%

So I'm not going to ask for a show of hands. %%rf:3.80%%

…

## 02:41 And so I think we should…

…

---
Source: [TED](<url>) · CC BY-NC-ND 4.0
```

- **時間戳**：每個小段**結尾**加 `%%rf:<秒，兩位小數>%%`。Obsidian 的註解在閱讀模式看不到；
  插件在 post-processor 裡用 `ctx.getSectionInfo(el)` 讀原始行，抓出這個註解。
  ⛔ 不用 block ID（`^xxx`）：Vocab Tracker 的段落討論用 block ID 當錨點，兩邊會打架。
- 解析用的 regex：`/%%rf:(\d+(?:\.\d+)?)%%\s*$/`。沒有時間戳的段落 = 不能點播，但不影響其他段。
- 使用者改了文字也沒關係，只要註解還在，該段就能播。
- `rf-read`：第一次播放這篇的任何一段時，插件用 `fileManager.processFrontMatter` 寫入當天日期（YYYY-MM-DD）；
  已存在就不動。瀏覽面板的「已讀」篩選看這個欄位（§3.4）。2026-10-14 使用者訂定（docs/feature/1014-report.md Q2）。
- 重複載入：用 frontmatter `rf-source` + `rf-id` 判斷，已存在就跳過（列表上標示「已載入」）。
- **版本**：`rf-schema: 2`（2026-10-14 起，加入大段／小段，§1.1）。`rf-schema: 1` 的舊筆記（一個 TED 原段落 = 一段、沒有標題）
  插件照樣能播；不提供轉換（使用者訂定：舊的自己刪掉重新載入）。
- `cover`／`thumbnail`：圖片**網址**（不下載圖檔），給筆記列表（例：Bases 卡片檢視的圖片屬性）用；
  TED 沒有圖時整行省略。2026-10-14 使用者要求加入。
- 檔名：預設 `<資料夾>/TED/<published> <title>.md`；title 裡 `\/:*?"<>|#^[]` 換成空白（再壓連續空白、去頭尾）。
- 段落文字跳脫（確保一段 = 一個段落區塊、只有結尾一對註解）：換行與連續空白壓成一個空白；
  行首 `# > - + * [ < ` ~ _ = |` 前加 `\`，行首 `1.`／`1)` → `1\.`／`1\)`；
  後面緊接 `%` 的 `%` 換成 `%\`（`%%` → `%\%`，閱讀模式仍顯示 `%%`）。文字為空的段落不輸出。
- YAML 純量含 `:`、`#`、引號等特殊字元就加雙引號（所以網址欄位會是 `"https://…"`，合法 YAML）。

### 1.1 大段與小段（rf-schema 2；2026-10-14 使用者訂定）
- **小段** = 一般段落，每段一個時間戳（有 ▶、會高亮）。把 TED 的原段落按句子切開：
  - 斷句：`.` `?` `!`（可接右引號／括號）＋空白，且下一個字元是大寫、數字、左引號或左括號；
    `Mr.` `Dr.` `St.` `vs.` `e.g.` 等縮寫、單一大寫字母（`J.`）、`U.S.` 這類不斷。
  - 一句 **≤ 8 個字**就接到下一句；最後剩下的短句接到前一個小段。小段不跨 TED 原段落。
  - 時間：TED 原段落的第一個小段 = 第一個字幕行的 time；其他小段 = 句首所在字幕行的 time，
    依句首在該行的字元位置往下一行的 time **線性內插**（最後一行的結束 = 下一個 TED 段落開頭，沒有就 +3 s）。
    實測誤差見 LEDGER（驗證工具 `pipeline/tools/ted_chunk_check.py`）。
- **大段** = `## <時鐘> <該段第一個非舞台提示小段的前 7 個字>…`（時鐘 `mm:ss`，超過一小時 `h:mm:ss`）。
  標題行沒有時間戳。Obsidian 原生的標題收合與大綱就用這個。
  - 切點：距本大段開頭 ≥ **150 s** 後的第一個 TED 原段落開頭；拖到 **180 s** 還沒有就在任何小段切。
    ⛔ 不在只有舞台提示的小段（`(Applause)`）切；離全文最後一個小段 < 45 s 不再切（避免尾巴一小節）。
  - 第一個大段從 00:00（第一個小段）開始，所以大綱從頭到尾都有。
- 閱讀模式：大段標題後面也有 ▶（從該段第一個小段播；放後面是因為標題前是收合箭頭的位置）；播放進到被收起的大段時自動展開；
  懸浮卡片顯示「第 n / N 節」。

### 1.2 書（rf-source: book；2026-10-17 使用者訂定）
使用者自己的 epub 用 TTS 念成 m4a、放在使用者私人的儲存空間；md 由使用者自己的工具（`private-podcast/tools/export_md.py`，
不在本 repo）產生、自己放進 vault。插件只負責**讀得懂、播得了**，不產生、不下載書的筆記。

```markdown
---
rf-source: book
rf-id: androids-ch17            # <書 slug>-<章 id>
rf-audio: "https://<worker>/<secret>/androids/ch17.m4a"   # 直接的音檔，不是 m3u8
rf-schema: 2
title: SEVENTEEN
book: "Do Androids Dream of Electric Sheep?"
author: Philip K. Dick
episode: 17
duration: 720
license: "私人收聽：使用者自己的 epub，不公開"
tags: [reading-feed, book]
---

## 00:00 Afterward they enjoyed a great luxury: Rick…

Afterward they enjoyed a great luxury: Rick had room service bring up coffee. %%rf:0.80%%

…

---
Source: 《書名》 作者 · 私人收聽，不公開 · [[16 SIXTEEN|← 上一章]] · [[18 EIGHTEEN|下一章 →]]
```
- 時間戳、大段／小段、跳脫規則同 §1／§1.1；只是時間來自 TTS（每個小段念出的起點），不是字幕。
- 檔名 `<書名資料夾>/<兩位集數> <章名>.md`（例：`17 SEVENTEEN.md`）；一本書一個資料夾。
  沒有 `published` → 上／下一篇、播完接下一篇依**檔名**排序（數字照數值比，`100` 在 `99` 後）= 依章節順序（§3.1）。
- `rf-audio` 是直接的音檔網址（`.m4a`／`.mp3`／`.mp4`；伺服器要支援 Range／206 才能拖曳）→ 所有平台直接設 `audio.src`，不走 hls.js（§3.1）。
  ⛔ repo 裡（測試 fixture、文件）不寫真的網址或 secret，一律用 `https://audio.example.test/…`。
- 鎖定畫面：artist = `author`、album = `book`（TED 是 `speaker`、"Reading Feed"）。書沒有 `cover` 就不顯示封面。
- **憲法 2（出處與授權）對書的解讀**：使用者自己的書、只在自己的 vault、不散布 → 結尾 Source 行附書名與作者、`license` 註明私人收聽即可。
- TED 專屬的不適用：瀏覽面板（列表、載入、狀態篩選、收藏）只列 TED；§2 的抓取與片頭偏移與書無關。
  `rf-source` + `rf-id` 照樣是唯一鍵（`book:androids-ch17`），不會跟 TED 撞。

## 2. TED：怎麼抓

### 2.1 列表（GraphQL，用 Obsidian 的 `requestUrl`，不受 CORS 限制）
```
POST https://www.ted.com/graphql   content-type: application/json
{ videos(first: 30, after: <cursor>, language: "en") {
    totalCount pageInfo { endCursor hasNextPage }
    nodes { slug title presenterDisplayName publishedAt duration topics { nodes { name } }
            primaryImageSet { url aspectRatioName } } } }
```
- 圖片：`primaryImageSet[]` 有 `16x9`（`…-embed.jpg`）、`4x3`（stageshot）、`2x1` 幾種。
  `cover` = `aspectRatioName == "16x9"` 的 `url`（沒有就取第一張；空陣列 → null）；
  `thumbnail` = cover 網址加 `?w=320`（`pi.tedcdn.com/r/` 是縮圖服務：290 KB → 9 KB，回 `access-control-allow-origin: *`）。
- 依新到舊排序；cursor 是像 offset 的字串。
- **GraphQL 不能篩選**（V1-1 實測）：`videos` 只接受 `first／after／before／last／language／id`，introspection 關閉；
  分類、關鍵字、長度一律在插件端對已載入的頁面篩選（topics、title、speaker、duration）。
- 列表沒有「有沒有英文 transcript」欄位 → 用 §2.5 的內建排除清單，加上載入時發現的（`NoTranscriptError`）。
- 請求間隔 ≥ 300 ms；結果在記憶體快取，面板開著時不重抓。

### 2.2 單篇（talk 頁的 `__NEXT_DATA__`）
- `GET https://www.ted.com/talks/<slug>` → 取 `<script id="__NEXT_DATA__">` 的 JSON。
- 段落：`props.pageProps.transcriptData.translation.paragraphs[]`；一個 paragraph = 一段，
  文字 = 各 cue 的 `text` 以空白串接（cue 內的換行也換成空白、連續空白壓成一個）。
- 段落開始時間 = 第一個 cue 的 `time`（毫秒 → 秒），再依 §2.4 處理片頭偏移。
- 每個 cue（字幕行，約 3 s）的 `text` 與 `time` 也保留（`Paragraph.cues`），給 §1.1 算小段時間。
- 中繼資料：`props.pageProps.videoData` 的 `title`、`presenterDisplayName`、`publishedAt`、`duration`、`topics.nodes[].name`。
- 沒有英文 transcript（`transcriptData` 為 null 或 paragraphs 為空）→ `NoTranscriptError`；列表無法預先標示（見 §2.1）。

### 2.3 音源
- `videoData.hlsUrl`（master playlist）**去掉 `intro_master_id` 參數**（不要片頭）。
- 解析 master，取 `#EXT-X-MEDIA:TYPE=AUDIO` 裡 `NAME="low"`（單聲道，約 64 kbps）的 URI，
  轉成絕對網址寫進 `rf-audio`；沒有 low 就用 medium。
- 片段是 MPEG-TS（AAC），回應帶 `access-control-allow-origin: *`。

### 2.4 片頭偏移（V1-1 驗證，2026-10-14）
- **cue `time` 以不帶片頭版為準 → 不用扣**：`start` = 第一個 cue 的毫秒 ÷ 1000，搭配去掉 `intro_master_id` 的音源，時間軸一致。
- 只要去掉 `hlsUrl` 的 `intro_master_id`：帶參數時 master 裡每個 audio URI 都會帶同一參數，去掉後就乾淨。
- 舊 talk（約 2010）的 cue 只精確到整秒；跟隨與 ▶ 仍可用，但段首可能早／晚 ≤ 1 s。
- 驗證工具：`pipeline/tools/ted_intro_check.py`（ffmpeg 取前 90 s ＋ mlx-whisper 逐詞時間，用連續 3 詞比對，只用 1 詞會被 "I" 誤配）。數字見 LEDGER。

### 2.5 沒有英文逐字稿的 talk（2026-10-14 使用者訂定）
- 例：「Beyond the Talk」系列。GraphQL 列表照樣會列出，但 talk 頁 `transcriptData` 沒有段落。
- **內建清單**：`pipeline/tools/ted_no_transcript.py` 對全部 talk 逐篇檢查，產出 `src/core/ted/noTranscript.json`
  （只有 slug）。清單裡的 talk **不列在面板上**。要更新就重跑腳本、重新 build 發版。
- **執行期發現的**（清單之後才上架的新 talk）：載入失敗是 `NoTranscriptError` → slug 記進設定 `noTranscript`，
  之後**跟內建清單一樣不列出**（2026-10-14 round 2 改；原本是反灰）。當次的失敗清單仍會寫出來。其他錯誤不記（下次可重試）。

## 3. 播放與同步

### 3.1 播放器
- 整個插件只有**一個** `HTMLAudioElement`，一次只播一篇。
- 網址路徑（不含 query／fragment）不是 `.m3u8` → 直接的音檔（書，§1.2），**所有平台**直接設 `src`（`core/audio.ts` 的 `isHlsUrl`）。
- 是 HLS 時，能不能原生播：`audio.canPlayType("application/vnd.apple.mpegurl")` 非空（iPhone／iPad）→ 直接設 `src`；
  否則（桌面、Android）用 **hls.js**（`hls.light` 版）掛 MSE。hls.js 載入失敗時，改用以 `requestUrl`
  實作的自訂 loader 重試一次。
- **懸浮播放器**（2026-10-14 使用者訂定；round 2 改成圓鈕＋卡片，取代整條膠囊列）：
  - rf 筆記在閱讀模式**一打開就有**，平常是一顆**灰底圓鈕**（耳機圖示：播放中藍色、其他時候白色）。
    預設位置：桌面右上、手機／平板右下（依 `Platform.isMobile`，不看寬度）。**可拖動**，位置存在設定
    `dockPos.desktop`／`dockPos.mobile`（圓心佔視圖寬高的比例，所有 rf 筆記共用）。
  - 點圓鈕展開卡片（往空間大的一側開；再點圓鈕收起）：**正在播的那篇的標題**、段落 n / N、速度、目前段落文字；
    一排按鈕：上一篇、上一段、播放／暫停、下一段、下一篇、「⋯」（播放歷史〔§3.5〕、速度、跟隨、回到朗讀位置〔跟隨暫停時才有〕、停止）。
    播的是別篇時多出一排「播放這篇」「跳到該篇 ›」（點標題也可以跳）。
    round 3 拿掉：狀態文字、關閉 ×、收藏（收藏只在側欄）、「回到朗讀位置」大按鈕（換段時本來就會恢復跟隨）。
  - 卡片的按鈕一律作用在**播放器裡的那篇**；播放器空著時才作用在畫面上這篇（播放 = 從第一段開始播）。
  - 右側欄列表：播放器裡的那篇高亮，標題前加 🔊（播放中藍色）。
  - 上／下一段：播放中就接著播；暫停中只移動位置（高亮跟著走）。
    **跳過只有舞台提示的段落**（整段只有括號，例 `(Applause)`、`(Laughter) (Music)`、`(Voice breaking)`；
    `(Laughter) So I…` 這種有內容的不算）。md 不動：這些段落照樣有 ▶、照樣有時間戳，播放經過時照樣高亮；
    只在 `parseTimestamps` 標 `cue`，`stepIndex` 跳過。往那個方向已經沒有內容段就留在原地。
  - 上／下一篇：同資料夾的 rf 筆記，依 `published` 新到舊排序（下一篇 = 較舊；同一天或沒有 `published` 的依檔名，數字照數值比——書的章節就是這樣排，§1.2）；開啟該筆記並從頭播。
    iOS 要在點擊當下同步呼叫 `play()`（§3.2）：音源網址從 metadataCache 的 frontmatter 同步取得，時間戳表之後再補。
- **播完一篇後**（設定 `afterEnd`，2026-10-17 加；預設「播下一篇」）：停止／播下一篇（同上一條的排序，最後一篇播完就停）／
  播下一篇並循環（最後一篇接回第一篇）／重播這篇。在 `ended` 事件裡同步 `load` + `play`（同一個 audio 元素），
  所以鎖定畫面時也會接著播；畫面上開著原筆記的分頁跟著換成下一篇。▶ 設成「只播這段」時不接續。
- **鎖定畫面／控制中心**（Media Session）：標題、講者、封面（書：作者、書名，§1.2）；⏯、⏮／⏭ = 上／下一篇（作用在播放器裡的那篇；到頭尾繞回：最舊 ⏭ → 最新、最新 ⏮ → 最舊）。
  seekbackward／seekforward／seekto 明確設 null（不然 iOS 顯示 ±10 秒蓋掉 ⏮⏭），每次開播重新註冊。
- **自動閱讀模式**：開啟 rf 筆記時若不在閱讀模式就切過去（設定 `autoReadingMode`，預設開）。
- **屬性區**：rf 筆記整塊隱藏（只靠插件加的 class + CSS，不改 md）。Obsidian 用
  `.markdown-preview-view.show-properties .metadata-container { display: var(--metadata-display-reading) }`，
  權重比單純選擇器高 → 在 `.rf-note` 上把 `--metadata-display-reading`／`--metadata-display-editing` 設成 `none`。

### 3.2 每段 ▶
- markdown post-processor：筆記有 `rf-source` 才處理；段落有 `%%rf:t%%` 才加 ▶（class `rf-play`）。
- ▶ 與高亮用**段落序號**（第幾個時間戳，`data-rf-idx`）對應，⛔ 不用行號：第一次播放寫 `rf-read` 時
  Obsidian 會重排 frontmatter（`[a, b]` 展開成多行），已渲染段落上的行號全部失效。
  序號從插件自己的時間戳表（依 mtime 失效）算；`getSectionInfo().text` 在 post-processor 當下可能還是空字串。
- 點 ▶：`currentTime = t` 並播放，播完整篇（預設）；設定可改成「只播這段」（播到下一段的 t 就暫停）。
- iOS 只允許在使用者點擊的當下開始發聲 → `play()` 必須在 click handler 裡同步呼叫，不能先 await 別的事。

### 3.3 跟隨捲動
- `timeupdate` → 以二分搜尋找出 `start ≤ currentTime` 的最後一段 → 該段加 `rf-active` 高亮，捲到畫面中央。
- 使用者手動捲動（wheel／touchmove）後暫停跟隨，播放列顯示「回到朗讀位置」；按下或切到下一段時恢復。
- ⚠️ 閱讀模式會**虛擬化**長筆記，畫面外的段落沒有 DOM。要捲到還沒渲染的段落，用段落的**行號**
  （載入時就知道每段在第幾行）呼叫閱讀視圖的捲動 API（`previewMode.applyScroll(line)`）；
  DOM 出現後再加高亮。

### 3.4 已讀與收藏（瀏覽面板的狀態篩選）
- 篩選下拉：全部／未載入／已載入未讀／已讀／收藏（`StatusFilter`）。
- 已讀 = 筆記 frontmatter 有 `rf-read`（§1），從 metadataCache 讀。
- 收藏 = 書籤圖示（Lucide `bookmark`），列表每列都有、懸浮播放列也有；存在設定 `favorites`（`<rf-source>:<rf-id>`），
  沒載入的 talk 也能收藏。

### 3.5 播放歷史（2026-10-25 使用者訂定）
- 入口：懸浮卡片「⋯」→「播放歷史…」。開一個面板（桌面是 Modal；手機是從底部滑出的 sheet）。
- **一次播放**：從開始播放到停止或切到別篇。暫停後 30 分鐘內（`SESSION_GAP_MS`）再播，算同一次。
  每次記錄：開始時間、最後一次還在播的時間、到過的最小／最大段落序號（`data-rf-idx`，§3.2）、停下的那一段，以及那段開頭的幾個字。
  只在播放中才算數：暫停時按上／下一段不會擴大範圍。
- **每篇只留最近 3 次**（`HISTORY_PER_NOTE`）。存在設定 `history`（`data.json`），key 是筆記路徑。
  筆記或資料夾改名時跟著搬，刪除時一起刪；打開面板時，找不到檔案的那幾篇也會刪掉。
- **面板**：用筆記所在的資料夾分組，可以展開收合。資料夾名稱跟別的資料夾同名時，改顯示完整路徑。
  資料夾、資料夾裡的筆記都依最後一次播放排序，由新到舊。資料夾標題右邊顯示整個資料夾最後一次播放的時間，本週的時間用強調色。
  本週讀過的筆記，標題前加一個小點（「本週」從週一算起，用本地時間）。
  時間格式：今天 HH:mm／昨天 HH:mm／週X HH:mm（本週）／M/D HH:mm（今年）／YYYY/M/D。
  每筆顯示「時間（同一天且播了 1 分鐘以上就顯示到結束時間）· 第 a–b 段」，下面一行是開頭的幾個字。
- **打開時**：展開播放器裡那篇所在的資料夾，播放器空著就展開最近一次播放那篇的資料夾，並捲到那篇。
- **點一筆**：在點擊當下同步開始播放，從那次停下的那一段接著播（§3.2 的 iOS 規則）。然後開啟該筆記，或切到已經開著它的分頁。
  時間戳表會在打開面板時預先讀好。萬一還沒讀好，就先從頭播，讀到之後再跳到那一段。

### 3.6 頂部橫幅（2026-11-26 使用者訂定）
- 閱讀模式最上方顯示 `cover` 當背景的橫幅，疊底部漸層＋標題、`speaker`（書用 `author`）· `published` · 長度；
  有橫幅時隱藏 inline title（橫幅已有標題）。沒有 `cover`（例：書）就不顯示，也不留空框。
- 圖片只用網址、使用者端直接向 TED CDN 要，⛔ 不下載、不存進 vault（憲法 1）。`pi.tedcdn.com/r/` 的網址加 `?w=1200`。
- 掛在閱讀視圖的 `.mod-header` 第一個子元素：⛔ 不放 `.markdown-preview-sizer`（捲動／換筆記時會被清掉，見 PITFALLS）。
- 圖片載入失敗（離線、圖不見了）→ 拿掉橫幅、恢復 inline title。
- 補做：`rf-source: ted` 但沒有 `cover` 的舊筆記，打開時抓一次 talk 頁（`TedClient.fetchImages`），
  用 `processFrontMatter` 補寫 `cover`／`thumbnail`（§1 已有的欄位，不改格式合約）；失敗就等下次插件載入再試。

### 3.7 IELTS 篩選（2026-12-06 使用者要求；規則暫定、未校準）
- 瀏覽面板篩選列加「IELTS：全部／5／6／7」；列表每列的資訊行後面加 `· IELTS n`。
- 等級來自內建清單 `src/core/ted/ieltsLevels.json`（`{"5": [slug…], "6": […], "7": […]}`），由
  `pipeline/tools/ted_level_trial.py analyze` 產生；只有 slug 與等級，⛔ 不含原文（憲法 1）。
- 不在清單裡的 talk（較新的、表演類）選了 5／6／7 就不列；選「全部」照常列。
- 暫定規則（CEFR 對照 IELTS 5≈B1、6≈B2、7≈C1）：以 CEFR-J 1.5＋Octanove C1/C2 詞表算覆蓋率，
  B1 以內 ≥ 95% → 5；B2 以內 ≥ 95% → 6；其餘 → 7。只看詞彙，不看語速；wpm < 80（表演類）不分級。
  數字見 LEDGER 2026-12-06。發布前要在插件裡標詞表出處（CEFR-J 要求引用；Octanove 是 CC BY-SA 4.0）。

## 4. （之後）BBC 時間戳管線

v1 不做。設計保留在 git 歷史 `ed3a6c8` 的 METHOD.md（段落切法、指紋 fp、時間戳 JSON、whisper 對齊、驗收門檻），
做 BBC 時再搬回來。

## 5. 我的書（使用者自己的書庫；2026-10-17 使用者訂定）

只有知道使用者私人網址的人能用：插件連到**使用者自己在設定填的書庫網址**，列出底下有哪些書，下載成 §1.2 的 book 筆記。
⛔ 插件不提供任何書庫服務、不內建任何網址（設定沒有預設值；repo 裡的測試一律用 `https://audio.example.test/<"0"×32>/`）
→ 憲法 1 不受影響：我們不散布音檔或原文，書與音檔都在使用者自己的儲存空間。

### 5.1 書庫格式（由使用者自己的工具產生；插件只讀）
- 書庫網址 = `https://<host>/<32 位 hex secret>/`。設定也接受 `…/<secret>`、`…/library.json`，一律正規化成結尾 `/` 的 base
  （去掉 query／fragment；只接受 http(s)）。網址含 secret，設定欄位用密碼框。
- `GET <base>library.json` → `{"schema":1,"books":[{"slug","title","author","folder","chapters","timed","updated"}]}`
  （`chapters` 總章數、`timed` 已念章數、`updated` ISO 時間）。
- `GET <base><slug>/book.json` → `{"schema":1,"slug","title","author","folder","updated","chapters":[{"id","episode","title","file","name","sha","timed"}]}`
  （`sha` = 章節 md 內容 sha1 前 12 碼；`name` = vault 檔名，例 `01 ONE.md`）。
- `GET <base><slug>/<file>` → 章節 md（§1.2）。`timed: false` 的章有 `rf-source`／`rf-id`／`rf-schema` 但沒有 `rf-audio`、沒有 `%%rf%%`：
  純文字，不顯示播放器，也不算「下一章」（§3.1 的排序只看有 `rf-audio` 的筆記）。
- 全部用 `requestUrl` 抓（不受 CORS 限制）。`schema` 不是 1 → 格式錯誤；缺 `slug`／`id`／`file` 的項目略過。
- 網路來的 `slug`／`file` 組網址前逐段 `encodeURIComponent`，有空段、`.`、`..`、`\` 就拒絕。

### 5.2 下載位置
- `<存放資料夾>/Private Podcast/<book.folder>/<chapter.name>`（預設 `Reading Feed/Private Podcast/<書名>/01 ONE.md`）。
- `book.json` 可選 `section`（2026-12-17，讓手機從書庫下載故事）：只接受 `"Stories"`／`"Private Podcast"`，其他值或沒寫一律 `Private Podcast`。
  故事（`rf-source: story`，§1.3）用 `"section":"Stories"` → `<存放資料夾>/Stories/<book.folder>/`。
- `folder`／`name` 來自網路 → 再清理一次：`\/:*?"<>|#^[]` 與控制字元換成空白、壓空白、去頭尾空白與點；清完是空的就退回
  `slug`／`<兩位集數> <章名>`／`<id>`。結尾一律 `.md`。章名保留集數前綴（順序與「接下一章」靠它）。
- 每章的 rf-id = `<slug>-<chapter.id>`（§1.2）。

### 5.3 更新規則
- plugin data `librarySync.chapters[rf-id] = { sha, fp }`：上次下載的遠端 `sha`，與我們寫進去的內容的**指紋** `fp`。
- 指紋 = frontmatter **解析後的值**（排除插件自己寫的欄位：`rf-read`；用 Obsidian 的 `parseYaml`，所以寫 `rf-read` 造成的 YAML 重排不算修改）
  ＋ 內文（換行統一、去行尾空白）的 hash。使用者改 frontmatter（例：加 tag）或內文都算修改。
- 每章：本機沒有檔 → 寫入；本機指紋 = 上次寫的、遠端 `sha` 變了 → 覆蓋（例：那章念完多了時間戳）；本機被改過、遠端也變了 →
  **不覆蓋**，面板標示「本機有修改，未更新：<章名>」並提供「覆蓋本機修改」（按兩次確認）；遠端沒變 → 不動。
  檔案在但沒有紀錄（例：plugin data 遺失）→ 抓遠端比指紋，一樣就補紀錄，不一樣當成本機有修改。
- 覆蓋時保留原本的 `rf-read`。使用者自己搬走或改名的章節，下次會在原位置重新下載一份（插件只看路徑）。
- 書的列表狀態（不必先抓 book.json）：`librarySync.books[slug] = { updated, conflicts }`；
  沒紀錄 = 未下載、`updated` 跟書庫不同 = 有更新、相同 = 已是最新。有章節失敗時 `updated` 記成空字串，下次仍顯示「有更新」。
- 錯誤：404 →「書庫網址不對」；沒有回應 → 網路錯誤，面板有「重試」；單章失敗不影響其他章，列在結果裡。
