# Playwright／WinApp CLI 評估（research_only，2026-10-16 實測）

## 實際可用的工具與版本

- Python Playwright **1.62.0**（`Python312\Scripts\playwright.exe`，模組可 import）；
  自帶瀏覽器：chromium-1234、chromium_headless_shell-1234、firefox-1538、
  webkit-2336（`%USERPROFILE%\AppData\Local\ms-playwright`，2026-08-08 預裝）。
- 系統 Chrome：`C:\Program Files\Google\Chrome\Application\chrome.exe`（已安裝，
  實測時無執行中行程，故無可連接的工作階段）。
- Playwright MCP：本 agent 環境**無 MCP 工具面**，未安裝、未連接；
  `package.json` 無 playwright／`@playwright/mcp` 依賴。MCP 路徑不可用。
- Microsoft WinApp CLI（WinAppDriver）：**未安裝**
  （`Program Files\Windows Application Driver`、`System32`、Scripts 目錄皆無；
  `inspect.exe` 不在 PATH）。評估止於「不存在」，未安裝任何東西。

## 本地能力實證（零網路，file:// only，探針留於系統暫存未進 repo）

- 自帶 chromium headless 可啟動並渲染本地報表樣式頁。
- img 元素檢查可用：`complete=true`，`naturalWidth=2828／naturalHeight=1800`，
  與 `114_008.png` manifest 记载尺寸一致。
- 截圖落地＋SHA-256 可算（`a5f0e7d8…615b85eec68`，探針截圖，僅證能力）。
- `connect_over_cdp(127.0.0.1:9222)` 連線被拒（無操作者工作階段；未擅自建立）。
- 全程零網路導航；download 事件能力僅 API 層面知悉，**未實測**（無授權目標）。

## 四測試案例結果（單頁，未批次）

| 案例 | 圖片落地 | SHA-256 | 五態 |
|---|---|---|---|
| 114／001 | 是（1063758 B，2026-10-11 既有） | MATCH meta（`35dcc4d8…`） | image_content_verified（origin_verified=false 維持） |
| 114／002 | 是（1323306 B，2026-10-11 既有） | MATCH meta（`f4180e68…`） | 同上 |
| 114／008 | 是（679540 B，2026-10-11 既有） | MATCH meta（`a181de04…`） | 同上 |
| 113／008 | 否（本地無檔） | 無（未抓取） | 僅 link_exists 斷言；page_readable 未知 |

下載成功／雜湊一致**未**觸發任何 `origin_verified=true`（重編碼位元本就與伺服器檔不同）。

## 適用範圍與限制

- Playwright（library）：適用作**本地渲染／元素檢查／截圖**的測試工具；
  不得用來自帶瀏覽器或新啟 Chrome 對 CAC 做任何自動導航／下載
  （等同新建未授權爬蟲，違反 robots＋專案政策）。
  可連接操作者已開分頁的唯一正當方式是操作者自行以 remote-debugging 啟動
  後的 loopback CDP——本次無此工作階段，故未連接。
- Playwright MCP：本環境不可用；即使未來可用，也只能在操作者授權的單分頁、
  唯讀檢查範圍內使用，不得交出下載／檔案寫入。
- WinApp CLI：不存在；且其能力是 OS 層 UI 操作，無 DOM 擷取能力，
  不得當下載引擎。僅當未來「必須操作 Chrome 下載 UI」且有授權時才重評。

## 建議

- 不進入全量擷取：缺授權＋111–113 實圖全無＋全自動化未驗證。
- 沿用既有核准流程（手開單頁＋CDP readback＋runbook）；Playwright 僅作本地
  能力備援，不新增直接 HTTP 爬蟲，不新增依賴。
