# 新活動 Vercel 部署指南

目前正式部署目標是 **`新活動`**（Next.js + Prisma），不是舊版 `client/server`。

## 1. Vercel 專案設定

1. 前往 [Vercel](https://vercel.com) 匯入 GitHub 倉庫 `gigi0982/activity-record`
2. Framework Preset 選 **Next.js**
3. 使用 repo root 的 `vercel.json`，它會自動把 install / build 指到 `新活動`
4. Build Command 使用：
   ```bash
   cd 新活動 && npm run build
   ```
5. Install Command 使用：
   ```bash
   cd 新活動 && npm install
   ```

## 2. 必要環境變數

請在 Vercel Project Settings → Environment Variables 設定：

```bash
DATABASE_URL
DIRECT_URL
AUTH_SECRET
AUTH_PROVIDER
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
LINE_CHANNEL_ACCESS_TOKEN
```

說明：
- `AUTH_SECRET` 至少 32 字元
- `AUTH_PROVIDER` 常用值為 `local` 或 `supabase`
- `LINE_CHANNEL_ACCESS_TOKEN` 可留空

## 3. 本機部署前檢查

```bash
cd 新活動
npm install
npm run build
```

或在 repo 根目錄直接使用：

```bash
./deploy.sh
```

## 4. 佈署方式

### 方式 A：Vercel CLI

```bash
cd /path/to/activity-record
vercel --prod
```

### 方式 B：GitHub 自動部署

1. 提交並推送程式碼到 `main`
2. Vercel 會自動重新部署

## 5. 常見問題

### Prisma Client 找不到
目前 `新活動/package.json` 的 build 腳本已包含 `prisma generate`，若仍失敗請確認：

1. `DATABASE_URL` / `DIRECT_URL` 是否正確
2. root `vercel.json` 是否仍指向 `新活動`

### 部署到舊版系統
如果 Vercel 畫面仍顯示舊版 `client/server` 設定，請重新確認：

1. Project 綁定的 repo 是否正確
2. 最新部署是否使用目前的 repo root `vercel.json`
3. `vercel.json` 的 install / build 是否仍指到 `新活動`
