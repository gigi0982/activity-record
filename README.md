# 失智據點活動紀錄系統

宜蘭地區失智症照護據點的活動紀錄與管理系統。

## 專案結構

| 目錄 | 說明 | 狀態 |
|------|------|------|
| [`新活動/`](新活動/) | **現行系統** — Next.js 16 + Supabase PostgreSQL + Prisma | ✅ 正式運行 |
| [`care-centers/`](care-centers/) | 舊版系統 — Next.js 14 + Google Sheets | 已淘汰 |
| [`server/`](server/) | 最初版後端 — Express + Google Sheets/Firestore | 已淘汰 |
| [`google-apps-script/`](google-apps-script/) | 舊版 Google Sheets 輔助腳本 | 已淘汰 |

## 快速開始

功能介紹、本機開發、資料匯入請見 [`新活動/README.md`](新活動/README.md)。

部署與環境變數請見 [`新活動/DEPLOYMENT.md`](新活動/DEPLOYMENT.md)。

完整需求規格請見 [`中文需求提示詞.md`](中文需求提示詞.md)。

## 授權

MIT
