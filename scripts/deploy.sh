#!/usr/bin/env bash
# 一鍵上線（ZER-1691）：建前端 → 檢查與測試 → 有資料庫更新時先備份再套用 → 上傳 Worker。
# 任何一步失敗就停下，不會上線。用法：cd worker && npm run deploy
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_DIR="${IPAT_BACKUP_DIR:-$HOME/Documents/IPAT-backups}"
DB=ipat-db

step() { printf '\n== %s\n' "$1"; }

step "0/5 檢查有沒有未提交的修改（正式站要和 git 紀錄一致）"
if [ -n "$(git -C "$ROOT" status --porcelain)" ]; then
  git -C "$ROOT" status --short
  echo "有未提交的修改，先提交再上線。" >&2
  exit 1
fi

step "1/5 建置前端"
(cd "$ROOT/frontend" && npm run build)

step "2/5 Worker 型別檢查與測試"
(cd "$ROOT/worker" && npm run typecheck && npm test)

cd "$ROOT/worker"
step "3/5 檢查正式資料庫有沒有待套用的更新"
pending="$(npx wrangler d1 migrations list "$DB" --remote 2>&1)" || { echo "$pending" >&2; exit 1; }
if printf '%s' "$pending" | grep -q "No migrations to apply"; then
  echo "沒有資料庫更新，跳過備份與套用。"
else
  printf '%s\n' "$pending"
  step "4/5 先備份正式資料庫，再套用更新"
  mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR"
  backup="$BACKUP_DIR/$DB-$(date +%Y%m%d-%H%M%S).sql"
  npx wrangler d1 export "$DB" --remote --output "$backup"
  chmod 600 "$backup"
  echo "備份：$backup（內含報名個資，不要外傳）"
  npx wrangler d1 migrations apply "$DB" --remote
fi

step "5/5 上傳 Worker"
npx wrangler deploy
