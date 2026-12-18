# 新活動系統 — Next.js + Supabase 全新架構

失智據點活動紀錄系統的方案 A 重寫版。舊版（Next.js 14 + Google Sheets）已移除，需要時可從 git 歷史取回 `care-centers/`。

## 技術棧
- **Next.js 16** (App Router, Server Components, Server Actions, Turbopack)
- **Supabase PostgreSQL** + **Prisma 6**
- **Tailwind CSS 4** + Lucide Icons
- **JWT Session**（HttpOnly Cookie）+ **bcrypt**
- **LINE Messaging API**（健康異常推播）

## 已完成模組

| 模組 | 路徑 | 說明 |
|------|------|------|
| 認證 | `/login`, `/api/auth/*` | JWT Session、4 種角色 |
| 長者管理 | `/[site]/elders` | CRUD、軟刪除、緊急聯絡人、批次匯入 |
| 長者評估 | `/[site]/elders/assessment-scales` 等 | 評估量表、照顧者負荷量表、滿意度調查、關懷訪視、服務申請書 |
| 活動管理 | `/[site]/activities` | CRUD、月份篩選、3 項評分 |
| 快速登記 | `/[site]/quick` | 一頁式簽到 |
| 主題庫 / 課表 | `/[site]/topics`, `/[site]/schedule` | 主題自動帶入活動表單 |
| 健康紀錄 | `/[site]/health` | 量測登記 + **異常 LINE 推播** |
| 家屬 LINE | `/[site]/line-settings` | 綁定、通知選項 |
| 支出登記 | `/[site]/expense` | 零用金收入/支出、月份篩選、月結結轉 |
| 月結報表 | `/[site]/fees` | 收支對照 |
| 收費設定 | `/[site]/fee-settings` | 月費/餐費/交通費 |
| 司機報表 | `/[site]/driver-report` | 趟次、車資合計 |
| 會議紀錄 | `/[site]/meetings` | 日期/主題/出席者/內容 |
| 執行追蹤 | `/[site]/tracking` | 進度條 |
| 季度報表 | `/[site]/reports/quarterly` | 活動/評分/熱門主題 |
| 跨季比較 | `/[site]/reports/compare` | 變化率 |
| 管理後台 | `/admin/users`, `/admin/finance`, `/admin/audit` | 帳號 CRUD、跨據點財務、稽核紀錄 |
| LINE 發票草稿 | `/admin/line-receipts` | 記帳 Channel 傳入的待確認草稿 |
| BD03 額度 | `/admin/bd03` | 跨據點 BD03 補助額度 |

## Vercel + Supabase 部署

本專案正式環境採用 **Vercel 部署 Next.js**，資料庫使用 **Supabase PostgreSQL**。不需要使用 Render Blueprint。

### 1. Vercel 建立專案
- Framework: **Next.js**
- **Root Directory: `新活動`**（重要！）
- Build Command: `prisma generate && next build --webpack`

### 2. 環境變數

完整清單(含必填的 `CRON_SECRET`、`ASSIGN_DRIVER_API_SECRET` 與各 LINE Channel 變數)請見 **[DEPLOYMENT.md](DEPLOYMENT.md)**,以該文件為唯一事實來源。

### 3. 初始化資料庫（本機一次）
```bash
cd 新活動
cp .env.local.example .env
# 編輯 .env 填入 Supabase 連線字串
npx prisma db push
npx tsx prisma/seed.ts
```

### 4. 部署到正式站
```bash
cd 新活動
npm run lint
npm run build
npm run deploy:vercel-prebuilt
```

部署後可檢查：

```bash
curl -s https://new-activity-nine.vercel.app/api/health
```

### 5. 預設帳號（密碼 = `{帳號}2026`）
`admin` / `sanxing` / `luodong` / `dongguashan` / `jiaoxi`

> ⚠️ 這是 seed 的初始密碼,正式環境啟用後請立即於 `/admin/users` 更改所有帳號密碼。

## 本機開發
```bash
npm install
npm run dev   # http://localhost:3000
```

## 批次匯入長者清冊
將礁溪、羅東、冬瓜山三份 `.xlsx` 清冊放在專案上一層資料夾（預設 `/Users/feng/Downloads/活動紀錄`），檔名需包含對應據點名稱，系統會自動讀取檔案中的「服務中」清冊分頁。

```bash
cd 新活動
npm run import:elder-rosters -- --dry-run   # 先預覽新增/更新/略過筆數與原因
npm run import:elder-rosters                # 確認後寫入資料庫
```

日期、返案與結案原因的規則和網頁匯入相同：日期無法辨識、或有結案原因但沒有結案日期的列整列略過；有結案日期但沒填原因時保留原本的原因。
清冊列會讓結案或停用中的長者回到在案名單時，命令列預設略過並列出原因；核對後確定要返案，再加 `--allow-reopen`（返案時原結案紀錄會移到個案備註）。

若檔案放在其他資料夾：

```bash
npm run import:elder-rosters -- --dir /path/to/rosters
```

目前專案已實測可使用 **Supabase Auth（`public.users`）+ Supabase PostgreSQL pooler** 直接運行，不再依賴本機 Postgres fallback。
