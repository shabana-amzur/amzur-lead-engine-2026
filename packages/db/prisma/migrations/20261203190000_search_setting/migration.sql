-- CreateTable
CREATE TABLE "SearchSetting" (
    "id" TEXT NOT NULL,
    "builtin" BOOLEAN NOT NULL DEFAULT true,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "query" TEXT,
    "kind" TEXT,
    "lob" TEXT,
    "intent" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SearchSetting_pkey" PRIMARY KEY ("id")
);
