-- CreateTable
CREATE TABLE "LeadSnapshot" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'linkedin_post',
    "contentType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "sourceUrl" TEXT,
    "takenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LeadSnapshot_leadId_idx" ON "LeadSnapshot"("leadId");
