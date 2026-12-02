-- CreateTable
CREATE TABLE "SearchUsage" (
    "provider" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SearchUsage_pkey" PRIMARY KEY ("provider","month")
);
