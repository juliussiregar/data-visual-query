-- CreateTable
CREATE TABLE "alert_fingerprints" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "overview_id" UUID NOT NULL,
    "widget_id" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL DEFAULT '',
    "channel" TEXT NOT NULL DEFAULT 'whatsapp',
    "last_notified_at" TIMESTAMP(3) NOT NULL,
    "last_payload" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "alert_fingerprints_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "alert_fingerprints_project_id_idx" ON "alert_fingerprints"("project_id");

-- CreateIndex
CREATE INDEX "alert_fingerprints_last_notified_at_idx" ON "alert_fingerprints"("last_notified_at");

-- CreateIndex
CREATE UNIQUE INDEX "alert_fingerprints_overview_id_widget_id_channel_key" ON "alert_fingerprints"("overview_id", "widget_id", "channel");

-- AddForeignKey
ALTER TABLE "alert_fingerprints" ADD CONSTRAINT "alert_fingerprints_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_fingerprints" ADD CONSTRAINT "alert_fingerprints_overview_id_fkey" FOREIGN KEY ("overview_id") REFERENCES "overviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;
