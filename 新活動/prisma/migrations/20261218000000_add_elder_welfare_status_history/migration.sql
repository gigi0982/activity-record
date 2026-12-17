-- 身份別切換紀錄（JSON 陣列，每筆含生效日期），供交通車 BD03 自付額依當天生效的身份別計算。
-- 只新增可空欄位，沒有紀錄的舊資料不受影響；welfare_status 欄位維持不變，當作沒有紀錄覆蓋的日期的預設值。
ALTER TABLE "elders" ADD COLUMN IF NOT EXISTS "welfare_status_history" JSONB;
