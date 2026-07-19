# 部署指南

正式部署目標是 **`新活動/`**(Next.js + Prisma + Supabase),不是舊版 `client/server`。

完整的 Vercel 專案設定、環境變數清單、LINE Webhook 設定與發版流程,請見唯一事實來源:

**[`新活動/DEPLOYMENT.md`](新活動/DEPLOYMENT.md)**

快速發版:

```bash
cd 新活動
npm run lint && npm run build
npm run deploy:vercel-prebuilt
curl -s https://new-activity-nine.vercel.app/api/health
```
