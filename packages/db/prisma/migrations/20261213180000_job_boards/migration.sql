-- CreateTable
CREATE TABLE "JobBoard" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "company" TEXT,
    "source" TEXT,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkedAt" TIMESTAMP(3),
    "openJobs" INTEGER,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "matches" JSONB,

    CONSTRAINT "JobBoard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JobBoard_active_checkedAt_idx" ON "JobBoard"("active", "checkedAt");
