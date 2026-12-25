# 國際遊戲協會台灣分會官方網站（IPAT）

正式網址：https://ipat.org.tw （www 同）。設計開發 Zero Lin。

公開網站提供協會介紹、課程與線上報名、成員、消息、文章、活動花絮；後台（`/admin/login`）管理課程、報名、成員、消息、文章與相簿。

## 架構

| 部分 | 位置 | 說明 |
|---|---|---|
| 前端 | `frontend/` | Vue 3 + Vite + Bootstrap 5 的單頁網站，建置到 `frontend/dist` |
| 後端 | `worker/` | Cloudflare Worker（Hono），提供 `/api/*`、`/images/*`，並供應前端檔案 |
| 資料庫 | Cloudflare D1 `ipat-db` | 結構變更放在 `worker/migrations/` |
| 圖片 | Cloudflare R2 `ipat-images` | 經 `/images/*` 讀取 |
| 共用設定 | `shared/` | 協會帳號、課程時間規則等，前後端共用 |
| 上線 | `.github/workflows/deploy.yml` | 推到 `release` 才上線，見下方 |

報名會寄確認信與開課前提醒信（Cloudflare Email，排程每天 09:00 台灣時間），送出前要通過 Cloudflare Turnstile 真人驗證。

## 本機開發

```bash
cd frontend && npm install && npm run build
cd ../worker && npm install
cp .dev.vars.example .dev.vars   # 填本機用的值
npm run db:migrate               # 建本機資料庫
npm run dev                      # http://localhost:8787
```

測試與型別檢查：

```bash
cd worker && npm test && npm run typecheck
```

## 上線

`main` 是已合併、還沒上線的版本，`release` 是上線中的版本。合併到 `main` 不會上線。Zero 說「上線」後，把 `release` 推到他同意的那一版，`.github/workflows/deploy.yml` 就會上線：打包前端 → 印出資料庫還原點 → 套用待套用的 migration → 上傳 Worker。任何一步失敗就停下、不上線。

GitHub 上不做檢查，開 PR 前先在本機跑過上面的測試與型別檢查。上線失敗要重跑，到 Actions 對最新那一次按 Re-run（不要按更舊的紀錄）。要退回就從 `release` 開還原的分支，他同意後推上 `release`，再併回 `main`；資料庫不會跟著退回，見下一節。

`scripts/deploy.sh`（`cd worker && npm run deploy`）是 GitHub 不能用時的備用，由 Zero 自己在終端機執行（AI 會被守門擋下）；它會另外匯出資料庫到 `~/Documents/IPAT-backups/`（含報名個資，勿外傳）。

## 資料還原

D1 一直開著 Time Travel，可以把資料庫還原到保留期內的任一分鐘（Workers 付費方案 30 天、免費方案 7 天）。

```bash
cd worker
npx wrangler d1 time-travel info ipat-db --timestamp=2026-12-03T10:00:00+08:00   # 查該時間點
npx wrangler d1 time-travel restore ipat-db --timestamp=2026-12-03T10:00:00+08:00 # 還原（會覆蓋現在的資料）
```

還原會覆蓋之後的所有變更（包含新報名），執行前先確認時間點。上線腳本留下的 `.sql` 備份是文字檔，可直接打開查資料；整份還原以 Time Travel 為主。

## 歷史

2026-12 以前是 HTML + Firebase 的舊站；已搬到 Cloudflare，舊站檔案已從 repo 移除（要看可查 git 紀錄）。
