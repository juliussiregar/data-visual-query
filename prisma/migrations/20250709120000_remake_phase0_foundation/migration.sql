-- CreateEnum
CREATE TYPE "ProjectMemberRole" AS ENUM ('owner', 'co_owner', 'editor', 'viewer');

-- CreateEnum
CREATE TYPE "SyncConflictStatus" AS ENUM ('open', 'resolved');

-- AlterTable
ALTER TABLE "projects" ADD COLUMN "remake_migrated_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "project_members" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "ProjectMemberRole" NOT NULL DEFAULT 'viewer',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "master_tables" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "columns_json" JSONB NOT NULL DEFAULT '[]',
    "rows_json" JSONB NOT NULL DEFAULT '[]',
    "source_bindings_json" JSONB NOT NULL DEFAULT '[]',
    "recipe_json" JSONB,
    "sync_meta_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "master_tables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "overviews" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "layout_json" JSONB,
    "filters_json" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "overviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_conflicts" (
    "id" UUID NOT NULL,
    "master_table_id" UUID NOT NULL,
    "row_key" TEXT NOT NULL,
    "column_key" TEXT NOT NULL,
    "source_value" TEXT,
    "manual_value" TEXT,
    "status" "SyncConflictStatus" NOT NULL DEFAULT 'open',
    "resolved_value" TEXT,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sync_conflicts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_members_user_id_idx" ON "project_members"("user_id");

-- CreateIndex
CREATE INDEX "project_members_project_id_idx" ON "project_members"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_members_project_id_user_id_key" ON "project_members"("project_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "master_tables_project_id_key" ON "master_tables"("project_id");

-- CreateIndex
CREATE INDEX "overviews_project_id_idx" ON "overviews"("project_id");

-- CreateIndex
CREATE INDEX "overviews_project_id_sort_order_idx" ON "overviews"("project_id", "sort_order");

-- CreateIndex
CREATE INDEX "sync_conflicts_master_table_id_status_idx" ON "sync_conflicts"("master_table_id", "status");

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "master_tables" ADD CONSTRAINT "master_tables_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "overviews" ADD CONSTRAINT "overviews_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_conflicts" ADD CONSTRAINT "sync_conflicts_master_table_id_fkey" FOREIGN KEY ("master_table_id") REFERENCES "master_tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;
