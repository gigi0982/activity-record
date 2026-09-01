# Supabase 用量控制與照片儲存

> 更新日期:2026-07-30

## 為什麼 Egress 會爆掉

免費方案的 **Egress(資料傳出量)5GB/月**,曾一度衝到 106% 導致專案被限制。
關鍵是要分清兩個不同的指標:

| 指標 | 意義 | 曾經狀況 |
|------|------|----------|
| **Egress** | 每次讀取「傳出多少資料」的**累計量** | 🔴 5.293/5 GB (106%) |
| **Database Size** | 資料庫「目前存了多少」 | ✅ 308/500 MB |

**刪舊資料只會降低 Size,不會降低 Egress。** Egress 每個帳單週期歸零。

### 根本原因

活動照片以 **base64 直接存在 Postgres 欄位**,而 base64 存在資料庫有個致命特性:
**無法被瀏覽器或 CDN 快取**,每次頁面渲染都要從資料庫完整重傳一次。

已修掉的三個熱點:

1. **活動列表**(最大宗):一頁 20 筆全部撈出 base64,卻只用來顯示「📷 N 張」
   → 改用 `array_length(photos,1)` 只取張數,單次傳輸從**最多 68MB 降到幾百 bytes**
2. **快速登記**重複活動判斷:同樣只需要張數,卻整包撈出 → 同樣改法
3. **LINE 發票草稿**:一次撈 80 筆、每筆含最大 3MB 照片(**最多 240MB**)→ 改為每頁 20 筆分頁

### 照片壓縮也一併收緊

| 設定 | 原本 | 現在 |
|------|------|------|
| 編碼 | JPEG | **WebP**(同畫質小 25–35%,舊瀏覽器自動退回 JPEG) |
| 最長邊 | 1280px | 1024px |
| 品質 | 0.72 | 0.62 |
| 單張目標 / 上限 | 560KB / 850KB | **240KB / 400KB** |
| 每則活動合計 | 3400KB | **1600KB** |

新照片約為原本的 1/4(單張約 60–150KB)。只影響新上傳。

---

## File Storage:照片與 PDF 的正確歸宿

**可以,而且這才是正解。** 你的 File Storage 有 1GB 完全沒用到。

### 為什麼比存資料庫好

| | base64 存資料庫 | Supabase Storage |
|---|---|---|
| 快取 | ❌ 每次渲染都重新傳 | ✅ 瀏覽器 + CDN 快取,同張圖只傳一次 |
| 佔用額度 | Database Size(500MB) | File Storage(1GB,目前 0 使用) |
| Egress | 每次讀取都計入 | 首次之後走 **Cached Egress**(另有 5GB 額度,目前也是 0) |
| 體積 | base64 比原檔**膨脹約 33%** | 原始二進位大小 |

**同一張照片被看 100 次:存資料庫要傳 100 次;存 Storage 只傳 1 次。**

### 已實作

- [supabase-storage.ts](新活動/src/lib/supabase-storage.ts) — 用 REST API,**不需安裝新套件**;上傳時帶一年 immutable 快取標頭
- [activity-photo-upload.ts](新活動/src/lib/activity-photo-upload.ts) — 上傳用的 server action
- [ActivityForm.tsx](新活動/src/components/ActivityForm.tsx) — 壓縮後直接上傳 Storage,資料庫只存 URL
- **向下相容**:舊的 base64 照片照常顯示;Storage 未設定時自動退回原本流程並提示,功能不會中斷

### 啟用步驟(需在 Supabase 後台操作一次)

1. Supabase Dashboard → **Storage** → **New bucket**
2. 名稱填 `activity-photos`,**勾選 Public bucket**
3. 建立完成即生效(環境變數 `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` 已存在)

### 搬移既有照片(可選,會同時降低 Database Size)

```bash
cd 新活動
npm run migrate:activity-photos -- --dry-run        # 先看會搬幾張、可省多少空間
npm run migrate:activity-photos -- --limit 50       # 分批搬,避免一次消耗太多 egress
```

單張上傳失敗會保留原本的 base64(資料不會遺失),可重複執行直到顯示 0 則。

---

## 後續建議

- **PDF 同樣適用**:`buildStorageObjectPath` 已支援 `application/pdf`,長者簽名文件/服務申請書可用同一套搬過去
- **簽名文件目前存在 `AuditLog.metadata`(JSON,含 base64)**,是下一個值得處理的對象
- 若用量持續成長,Pro 方案(每月 $25)提供 250GB egress、8GB 資料庫、100GB 儲存
