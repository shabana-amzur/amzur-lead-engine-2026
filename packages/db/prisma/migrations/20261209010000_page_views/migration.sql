-- AlterTable
ALTER TABLE "SignIn" ADD COLUMN "beforeLog" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "PageView" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "sessionId" TEXT,
    "path" TEXT NOT NULL,
    "label" TEXT,
    "leadId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PageView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PageView_email_at_idx" ON "PageView"("email", "at");

-- CreateIndex
CREATE INDEX "PageView_at_idx" ON "PageView"("at");
