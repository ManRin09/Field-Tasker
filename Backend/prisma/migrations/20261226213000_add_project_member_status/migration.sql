-- CreateEnum
CREATE TYPE "ProjectMemberStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "ProjectMember" ADD COLUMN     "status" "ProjectMemberStatus" NOT NULL DEFAULT 'APPROVED';

-- CreateIndex
CREATE INDEX "ProjectMember_projectId_status_idx" ON "ProjectMember"("projectId", "status");
