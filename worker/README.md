# IPAT 新版（Worker + 前端）

前端（`../frontend`，Vue 3 + Vite）與 API（Hono + D1 + R2）是同一個 Worker：頁面由 Workers static assets 提供，`/api/*` 與 `/images/*` 先進 Worker 程式。同一個網址，不需要 CORS。

## 機密

後台登入需要兩個機密，都不放在 `wrangler.toml`：

| 名稱 | 說明 |
|---|---|
| `ADMIN_PASSWORD_HASH` | 管理員密碼的 PBKDF2 雜湊 |
| `JWT_SECRET` | 簽 token 的金鑰，至少 32 字元隨機值，不得用舊的 `change-me-in-production` |

- 本機：複製 `.dev.vars.example` 為 `.dev.vars`（已在 `.gitignore`）並填值。
- 產生密碼雜湊：`npm run hash-password -- '<密碼>'`，把輸出整行貼到 `ADMIN_PASSWORD_HASH=` 後面。
- 正式環境：`npx wrangler secret put ADMIN_PASSWORD_HASH`、`npx wrangler secret put JWT_SECRET`（上線另卡處理）。
- 未設定或格式不對時，後台登入回 503；公開內容與課程報名仍可使用。換新的 `JWT_SECRET` 會讓舊 token 失效。

## 本機啟動

```sh
cd frontend && npm install && npm run build        # 產生 frontend/dist
cd ../worker && npm install
npm run db:migrate                                  # 套用 migrations/ 到本機 D1
npm run db:seed                                     # 選用：匯入範例資料
npm run dev                                         # 一個網址同時提供頁面與 API（預設 http://localhost:8787）
```

只改前端、想要熱更新時：照上面先啟動 `npm run dev`（worker），再開另一個終端機 `cd frontend && npm run dev`，Vite 會把 `/api`、`/images` 轉給 8787。

## 資料表修改

用 `migrations/` 記錄，新增一支編號遞增的 `.sql`，不要改已套用的舊檔。`0001_init.sql` 是原本的完整結構，`0002` 加報名的報到與匯款欄位。

## 圖片

後台上傳每次都產生新檔名（`/images/<分類>/<唯一碼>.<副檔名>`），網址寫進該筆資料的 `image_url`；公開讀取長期快取。僅收 JPG、PNG、WebP、GIF，上限 5MB。換圖不會刪除舊檔。

## 測試

`npm test`（tsx 執行 `tests/*.test.ts`，用 Node 內建 SQLite 套 migrations，不碰任何 Cloudflare 資源）；型別檢查 `npm run typecheck`。
