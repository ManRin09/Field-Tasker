-- CreateTable
CREATE TABLE "ProjectSettings" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "file_limit_enabled" BOOLEAN NOT NULL DEFAULT false,
    "file_max_size_mb" DOUBLE PRECISION,
    "photo_limit_enabled" BOOLEAN NOT NULL DEFAULT false,
    "photo_max_size_mb" DOUBLE PRECISION,
    "project_location_enabled" BOOLEAN NOT NULL DEFAULT false,
    "project_latitude" DOUBLE PRECISION,
    "project_longitude" DOUBLE PRECISION,
    "project_address" TEXT NOT NULL DEFAULT '',
    "team_location_tracking_enabled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectMemberLocation" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "accuracy" DOUBLE PRECISION,
    "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectMemberLocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectSettings_project_id_key" ON "ProjectSettings"("project_id");

-- CreateIndex
CREATE INDEX "ProjectSettings_tenant_id_idx" ON "ProjectSettings"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectMemberLocation_project_id_user_id_key" ON "ProjectMemberLocation"("project_id", "user_id");

-- CreateIndex
CREATE INDEX "ProjectMemberLocation_tenant_id_project_id_idx" ON "ProjectMemberLocation"("tenant_id", "project_id");

-- CreateIndex
CREATE INDEX "ProjectMemberLocation_project_id_recorded_at_idx" ON "ProjectMemberLocation"("project_id", "recorded_at");

-- AddForeignKey
ALTER TABLE "ProjectSettings" ADD CONSTRAINT "ProjectSettings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectSettings" ADD CONSTRAINT "ProjectSettings_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectMemberLocation" ADD CONSTRAINT "ProjectMemberLocation_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectMemberLocation" ADD CONSTRAINT "ProjectMemberLocation_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectMemberLocation" ADD CONSTRAINT "ProjectMemberLocation_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
