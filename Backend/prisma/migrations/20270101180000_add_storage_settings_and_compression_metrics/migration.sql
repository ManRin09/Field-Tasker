-- AlterTable Tenant: track cumulative compression savings metrics
ALTER TABLE "Tenant"
ADD COLUMN "storageSavedBytes" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN "storageOriginalBytes" BIGINT NOT NULL DEFAULT 0;

-- AlterTable DocumentFile: per-file compression metrics
ALTER TABLE "DocumentFile"
ADD COLUMN "originalSizeBytes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "savedBytes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "isCompressed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "compressionEncoding" TEXT;

-- AlterTable TaskSubmissionFile: per-file compression metrics
ALTER TABLE "TaskSubmissionFile"
ADD COLUMN "originalSizeBytes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "savedBytes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "isCompressed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "compressionEncoding" TEXT;

-- CreateTable TenantStorageSettings
CREATE TABLE "TenantStorageSettings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "perFileLimitEnabled" BOOLEAN NOT NULL DEFAULT false,
    "perFileMaxSizeMb" INTEGER,
    "photoCompressionEnabled" BOOLEAN NOT NULL DEFAULT true,
    "photoCompressionQuality" INTEGER NOT NULL DEFAULT 80,
    "fileCompressionEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantStorageSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TenantStorageSettings_tenantId_key" ON "TenantStorageSettings"("tenantId");

-- AddForeignKey
ALTER TABLE "TenantStorageSettings"
ADD CONSTRAINT "TenantStorageSettings_tenantId_fkey"
FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
