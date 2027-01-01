-- AlterTable
ALTER TABLE "ProjectMember" ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "ProjectMember_projectId_status_is_active_idx" ON "ProjectMember"("projectId", "status", "is_active");
