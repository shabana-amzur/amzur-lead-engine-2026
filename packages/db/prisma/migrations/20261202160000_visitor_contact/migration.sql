-- CreateTable
CREATE TABLE "VisitorContact" (
    "personId" TEXT NOT NULL,
    "companyDomain" TEXT,
    "companyName" TEXT,
    "name" TEXT NOT NULL,
    "title" TEXT,
    "email" TEXT,
    "emailStatus" TEXT,
    "linkedinUrl" TEXT,
    "revealedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VisitorContact_pkey" PRIMARY KEY ("personId")
);

-- CreateIndex
CREATE INDEX "VisitorContact_companyDomain_idx" ON "VisitorContact"("companyDomain");
