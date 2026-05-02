# 新活動系統 — Next.js + Supabase 全新架構

失智據點活動紀錄系統的方案 A 重寫版。原專案請見 `care-centers/`（Next.js 14 + Google Sheets）。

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
| 長者管理 | `/[site]/elders` | CRUD、軟刪除、緊急聯絡人 |
| 活動管理 | `/[site]/activities` | CRUD、月份篩選、3 項評分 |
| 快速登記 | `/[site]/quick` | 一頁式簽到 |
| 主題庫 / 課表 | `/[site]/topics`, `/[site]/schedule` | 主題自動帶入活動表單 |
| 健康紀錄 | `/[site]/health` | 量測登記 + **異常 LINE 推播** |
| 家屬 LINE | `/[site]/line-settings` | 綁定、通知選項 |
| 支出登記 | `/[site]/expense` | 分類、月份篩選 |
| 月結報表 | `/[site]/fees` | 收支對照 |
| 收費設定 | `/[site]/fee-settings` | 月費/餐費/交通費 |
| 司機報表 | `/[site]/driver-report` | 趟次、車資合計 |
| 會議紀錄 | `/[site]/meetings` | 日期/主題/出席者/內容 |
| 執行追蹤 | `/[site]/tracking` | 進度條 |
| 季度報表 | `/[site]/reports/quarterly` | 活動/評分/熱門主題 |
| 跨季比較 | `/[site]/reports/compare` | 變化率 |
| 管理後台 | `/admin/users`, `/admin/finance` | 帳號 CRUD、跨據點財務 |

## Vercel 部署

### 1. Vercel 建立專案
- Framework: **Next.js**
- **Root Directory: `新活動`**（重要！）
- Build Command: `prisma generate && next build`

### 2. 環境變數
```
DATABASE_URL       # Supabase Pooling (port 6543, ?pgbouncer=true)
DIRECT_URL         # 優先用 Supabase Direct (port 5432)；若目前網路無法直連，可暫時與 DATABASE_URL 相同
AUTH_SECRET        # 至少 32 字元隨機字串
AUTH_PROVIDER      # local 或 supabase
SUPABASE_URL       # 若 AUTH_PROVIDER=supabase，直接查 public.users
SUPABASE_SERVICE_ROLE_KEY  # 若 AUTH_PROVIDER=supabase，伺服器端使用
LINE_CHANNEL_ACCESS_TOKEN  # 選填
```

### 3. 初始化資料庫（本機一次）
```bash
cd 新活動
cp .env.local.example .env
# 編輯 .env 填入 Supabase 連線字串
npx prisma db push
npx tsx prisma/seed.ts
```

### 4. 預設帳號（密碼 = `{帳號}2026`）
`admin` / `sanxing` / `luodong` / `dongguashan` / `jiaoxi`

## 本機開發
```bash
npm install
npm run dev   # http://localhost:3000
```

## 批次匯入長者清冊
將礁溪、羅東、冬瓜山三份 `.xlsx` 清冊放在專案上一層資料夾（預設 `/Users/feng/Downloads/活動紀錄`），檔名需包含對應據點名稱，系統會自動讀取檔案中的「服務中」清冊分頁。

```bash
cd 新活動
npm run import:elder-rosters -- --dry-run   # 先預覽新增/更新筆數
npm run import:elder-rosters                # 確認後寫入資料庫
```

若檔案放在其他資料夾：

```bash
npm run import:elder-rosters -- --dir /path/to/rosters
```

目前專案已實測可使用 **Supabase Auth（`public.users`）+ Supabase PostgreSQL pooler** 直接運行，不再依賴本機 Postgres fallback。

## 已驗證
- `npx tsc --noEmit` ✅ 0 錯誤
- `next build` ✅ 26 條路由編譯成功
