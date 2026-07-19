# 新活動系統部署與環境變數

本文件補充 `README.md` 與根目錄部署指南，重點放在 Vercel 正式環境的安全設定。

## Vercel 專案設定

- Framework Preset：Next.js
- Root Directory：`新活動`
- Install Command：`npm install`
- Build Command：`prisma generate && next build --webpack`
- Output Directory：`.next`
- Production URL：`https://new-activity-nine.vercel.app`

本專案正式站採用 **Vercel + Supabase PostgreSQL**，不需要建立 Render Blueprint。Render 畫面若要求 Connect repository，可直接略過，避免建立第二套部署來源。

## 正式環境變數

請在 Vercel Project Settings → Environment Variables 設定正式環境變數，不要依賴部署時讀取本機 `.env` 檔。

### 必填

| 變數 | 用途 | 注意事項 |
| --- | --- | --- |
| `DATABASE_URL` | Prisma / Supabase PostgreSQL 連線 | 建議使用 Supabase pooler 連線字串。 |
| `DIRECT_URL` | Prisma migration / direct connection | 可使用 Supabase direct 連線；若網路限制無法直連，可暫時與 `DATABASE_URL` 相同。 |
| `AUTH_SECRET` | HttpOnly Cookie JWT 簽章 | 至少 32 字元隨機字串，正式環境不可使用測試值。 |
| `CRON_SECRET` | 保護 `/api/cron/driver-salary` | 必填；缺少時 cron API 回傳 503。 |
| `ASSIGN_DRIVER_API_SECRET` | 保護 `/api/line/assign-driver` | 必填；呼叫時需帶 `Authorization: Bearer <ASSIGN_DRIVER_API_SECRET>`。 |

### 依功能啟用

| 變數 | 用途 | 注意事項 |
| --- | --- | --- |
| `AUTH_PROVIDER` | 登入來源 | 預設 `local`；若要走 Supabase users REST 查詢，設為 `supabase`。 |
| `SUPABASE_URL` | Supabase REST API URL | 僅 `AUTH_PROVIDER=supabase` 時需要。 |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key | 僅伺服器端使用，絕不可放在前端或公開文件。 |
| `LINE_DRIVER_CHANNEL_ACCESS_TOKEN` | 司機通知 LINE Channel push message | 司機週薪、司機派車通知會優先使用；若未設定則退回使用家屬/舊版 Channel token。 |
| `LINE_FAMILY_CHANNEL_ACCESS_TOKEN` | 家屬/健康通知 LINE Channel push message | 健康異常與家屬通知會優先使用；若未設定則退回使用 `LINE_CHANNEL_ACCESS_TOKEN`。 |
| `LINE_FAMILY_CHANNEL_SECRET` | 家屬/健康通知 LINE webhook 簽章驗證 | 家屬 Channel webhook 啟用時需要；若未設定則退回使用 `LINE_CHANNEL_SECRET`。 |
| `LINE_ACCOUNTING_CHANNEL_ACCESS_TOKEN` | 記帳 LINE Channel reply/profile/image API | 記帳 Channel 用來回覆訊息、取得使用者名稱與讀取發票照片。 |
| `LINE_ACCOUNTING_CHANNEL_SECRET` | 記帳 LINE webhook 簽章驗證 | 記帳 Channel webhook 啟用時需要。 |
| `LINE_ACCOUNTING_USER_IDS` | 記帳 LINE 白名單 | 以逗號分隔可建立待確認記帳草稿的 LINE User ID。 |
| `LINE_CHANNEL_ACCESS_TOKEN` | 舊版 LINE Channel push message | 保留給舊設定相容；建議逐步改用 `LINE_FAMILY_CHANNEL_ACCESS_TOKEN`。 |
| `LINE_CHANNEL_SECRET` | 舊版 LINE webhook 簽章驗證 | 保留給舊設定相容；建議逐步改用 `LINE_FAMILY_CHANNEL_SECRET`。 |
| `LINE_ADMIN_URL` | LINE 官方帳號加入連結 | 未設定時會使用預設官方帳號連結。 |
| `PUBLIC_APP_URL` | 系統公開網址 | 建議設為 `https://new-activity-nine.vercel.app`，用於 LINE 訊息連結。 |
| `NEXT_PUBLIC_APP_URL` | 公開網址備援 | 若未設定 `PUBLIC_APP_URL`，司機週薪 LINE 連結會依序使用此值或 Vercel URL。 |

## LINE Webhook URL

家屬通知與記帳是兩個需要 webhook 的 LINE Channel；司機通知目前只負責 push message，不需要 webhook。

兩個 webhook Channel 請分別在 LINE Developers 後台設定不同 webhook：

| Channel | Webhook URL | 用途 |
| --- | --- | --- |
| 家屬/健康通知 Channel | `https://new-activity-nine.vercel.app/api/line/family-webhook` | 家屬登記、查詢 LINE User ID、健康通知相關互動。 |
| 記帳 Channel | `https://new-activity-nine.vercel.app/api/line/accounting-webhook` | 發票/收據照片與記帳文字建立待確認草稿。 |
| 舊版相容路由 | `https://new-activity-nine.vercel.app/api/line/webhook` | 等同家屬/健康通知 Channel，保留給既有設定。 |
| 司機通知 Channel | 不需要設定 webhook | 只用 `LINE_DRIVER_CHANNEL_ACCESS_TOKEN` 主動推播司機週薪與派車訊息。 |

記帳 Channel 只會建立 `line_receipt_drafts` 待確認草稿，不會直接新增正式財務紀錄；正式入帳仍需到後台「LINE 發票草稿」確認。

## Cron 安全要求

`/api/cron/driver-salary` 會依序檢查：

1. `CRON_SECRET` 是否存在；不存在回傳 503。
2. `Authorization` header 是否等於 `Bearer ${CRON_SECRET}`；不符合回傳 401。

部署後請確認 Vercel Cron 呼叫會帶入對應授權，或改由受控排程器呼叫並附上：

```bash
Authorization: Bearer <CRON_SECRET>
```

## 公開 API 安全要求

`/api/line/assign-driver` 會依序檢查：

1. `ASSIGN_DRIVER_API_SECRET` 是否存在；不存在回傳 503。
2. `Authorization` header 是否等於 `Bearer ${ASSIGN_DRIVER_API_SECRET}`；不符合回傳 401。
3. 同 IP 呼叫頻率；過於頻繁回傳 429。
4. `userId`、`location`、`driverName`、`fee`、`details`、`date` 的格式與長度限制。

呼叫範例：

```bash
curl -X POST https://new-activity-nine.vercel.app/api/line/assign-driver \
  -H "Authorization: Bearer <ASSIGN_DRIVER_API_SECRET>" \
  -H "Content-Type: application/json" \
  -d '{"userId":"Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx","location":"三星據點","details":"今日接送安排"}'
```

## Security Headers

[`next.config.ts`](next.config.ts) 已套用全站安全標頭：

- `Content-Security-Policy`
- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy`
- `Strict-Transport-Security`

若未來新增外部圖片、API、iframe、script 來源，需同步檢查並調整 CSP allowlist，避免功能被瀏覽器阻擋。

## 本機 `.env` 使用原則

- `.env*` 已列入 `.gitignore`，僅供本機開發使用。
- 不要把 Vercel token、Supabase service role key、LINE token、`AUTH_SECRET`、`CRON_SECRET` 或 `ASSIGN_DRIVER_API_SECRET` 貼到文件、Issue、PR 或 debug log。
- 如需檢查 Vercel CLI auth，本專案的 debug script 只會顯示 auth 檔案是否存在，不會輸出檔案內容。

## 部署前檢查

```bash
npm audit
npx tsc --noEmit
npm run lint
npm run test
npm run build
```

上述命令需全部通過後再部署到正式環境。

## Vercel + Supabase 發版流程

1. 在 Supabase 確認 `DATABASE_URL` 使用 pooler 連線字串，`DIRECT_URL` 使用 direct 連線字串或目前可用的同一組 pooler 字串。
2. 在 Vercel Project Settings → Environment Variables 補齊本文件列出的正式環境變數。
3. 若 Prisma schema 有變更，先在可控環境執行 `npx prisma db push`，確認 Supabase schema 與程式一致。
4. 執行預建置部署：

```bash
npm run deploy:vercel-prebuilt
```

5. 部署完成後檢查正式站與 Supabase 連線：

```bash
curl -s https://new-activity-nine.vercel.app/api/health
```
