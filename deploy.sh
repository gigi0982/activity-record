#!/bin/bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$ROOT_DIR/新活動"

echo "🚀 失智據點活動紀錄系統 - Vercel 部署"
echo "====================================="

if [ ! -d "$APP_DIR" ]; then
    echo "❌ 找不到 新活動 專案目錄"
    exit 1
fi

if [ ! -f "$APP_DIR/package.json" ]; then
    echo "❌ 新活動/package.json 不存在"
    exit 1
fi

echo "📦 專案目錄：$APP_DIR"
echo "🔎 檢查目前 Git 狀態（僅顯示，不自動提交）"
git -C "$ROOT_DIR" status --short || true

if command -v vercel >/dev/null 2>&1; then
    echo "🌐 使用 repo root 的 Vercel 專案設定部署..."
    (
        cd "$ROOT_DIR"
        vercel --prod
    )
else
    echo "⚠️  尚未安裝 Vercel CLI，未自動發佈。"
    echo "請先執行：npm i -g vercel"
    echo "然後在 repo 根目錄部署："
    echo "cd \"$ROOT_DIR\" && vercel --prod"
fi
