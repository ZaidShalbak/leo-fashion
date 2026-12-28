-- CreateTable
CREATE TABLE "TillShift" (
    "id" TEXT NOT NULL,
    "businessDate" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "userId" TEXT,
    "openingCashCents" INTEGER NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "countedCashCents" INTEGER,
    "expectedCashCents" INTEGER,
    "closedByUserId" TEXT,
    "closedAt" TIMESTAMP(3),
    "note" TEXT,

    CONSTRAINT "TillShift_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TillShift_openedAt_idx" ON "TillShift"("openedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TillShift_businessDate_number_key" ON "TillShift"("businessDate", "number");

-- AddForeignKey
ALTER TABLE "TillShift" ADD CONSTRAINT "TillShift_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TillShift" ADD CONSTRAINT "TillShift_closedByUserId_fkey" FOREIGN KEY ("closedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
