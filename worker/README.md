# IPAT 新版（Worker + 前端）

前端（`../frontend`，Vue 3 + Vite）與 API（Hono + D1 + R2）是同一個 Worker：頁面由 Workers static assets 提供，`/api/*` 與 `/images/*` 先進 Worker 程式。同一個網址，不需要 CORS。

## 後台帳號與機密

後台是個人帳號（Email＋密碼），存在 D1 的 `admins` 表；刪掉一列就撤銷該人權限，不需要換金鑰。機密都不放在 `wrangler.toml`：

| 名稱 | 說明 |
|---|---|
| `JWT_SECRET` | 簽 token 的金鑰，至少 32 字元隨機值，不得用舊的 `change-me-in-production` |
| `FIREBASE_SCRYPT_SIGNER_KEY`、`FIREBASE_SCRYPT_SALT_SEPARATOR` | 舊站 Firebase 密碼雜湊參數（機密）；`rounds`、`memCost` 非機密，在 `wrangler.toml` 的 `[vars]` |

- 本機：複製 `.dev.vars.example` 為 `.dev.vars`（已在 `.gitignore`）並填值。
- 正式環境：`npx wrangler secret put <名稱>`。換新的 `JWT_SECRET` 會讓舊 token 失效。
- 新增帳號或忘記密碼：`npm run admin:set-password -- --email <登入名> --local`（或 `--remote`），密碼從 stdin 輸入；帳號存在就覆寫，不存在就新增。
- 匯入舊站帳號：`npm run admin:import-firebase -- --file <Firebase 帳號 JSON> --local|--remote`。帳號檔含雜湊，放在 repo 外；已存在的帳號不覆寫。舊站帳號首次登入成功後，雜湊自動改存新站格式。
- 舊站雜湊登入需要 `nodejs_compat`（已在 `wrangler.toml`）與上述兩個機密；缺少時只有舊站雜湊的帳號登入回 503。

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

用 `migrations/` 記錄，新增一支編號遞增的 `.sql`，不要改已套用的舊檔。`0001_init.sql` 是原本的完整結構，之後各支依序加報名狀態與匯款、候補、管理員帳號、寄信紀錄、文章。

## 文章專區

管理員在後台 `/admin/articles` 新增、上架；公開 API（`/api/articles`）只回上架中的文章。單篇網址 `/articles/:id` 先進 Worker，把標題、摘要、封面寫進 HTML，貼到 LINE、Facebook 才有預覽。存檔要帶 `base_updated_at`（開始編輯時那一版），對不上回 409，不互相覆蓋。

## 圖片

後台上傳每次都產生新檔名（`/images/<分類>/<唯一碼>.<副檔名>`），網址寫進該筆資料的 `image_url`；公開讀取長期快取。僅收 JPG、PNG、WebP、GIF，上限 5MB。換圖不會刪除舊檔。

## 測試

`npm test`（tsx 執行 `tests/*.test.ts`，用 Node 內建 SQLite 套 migrations，不碰任何 Cloudflare 資源）；型別檢查 `npm run typecheck`。
