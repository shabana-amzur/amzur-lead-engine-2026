-- CreateTable
CREATE TABLE "SignalCheck" (
    "key" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignalCheck_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "SignalCheck_checkedAt_idx" ON "SignalCheck"("checkedAt");
