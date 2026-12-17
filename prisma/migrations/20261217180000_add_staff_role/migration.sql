-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'staff';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "soldByUserId" TEXT;

-- AlterTable
ALTER TABLE "StoreSettings" ADD COLUMN     "posMaxStaffDiscountPercent" INTEGER NOT NULL DEFAULT 20;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_soldByUserId_fkey" FOREIGN KEY ("soldByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

