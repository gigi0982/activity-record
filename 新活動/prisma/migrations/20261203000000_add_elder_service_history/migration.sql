-- 返案前已結束的服務期間（JSON 陣列），供過去月份的報表使用。只新增可空欄位，舊版程式不受影響。
ALTER TABLE "elders" ADD COLUMN IF NOT EXISTS "service_history" JSONB;
