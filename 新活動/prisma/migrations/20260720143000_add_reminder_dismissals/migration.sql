CREATE TABLE IF NOT EXISTS "reminder_dismissals" (
    "id" UUID NOT NULL,
    "site_id" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "reminder_key" TEXT NOT NULL,
    "dismissed_until" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reminder_dismissals_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "reminder_dismissals_site_id_fkey"
        FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "reminder_dismissals_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "reminder_dismissals_user_id_site_id_reminder_key_key"
ON "reminder_dismissals"("user_id", "site_id", "reminder_key");

CREATE INDEX IF NOT EXISTS "reminder_dismissals_site_id_user_id_dismissed_until_idx"
ON "reminder_dismissals"("site_id", "user_id", "dismissed_until");
