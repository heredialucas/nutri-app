-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "gymMembership" TEXT,
ADD COLUMN     "hasPersonalTrainer" BOOLEAN,
ADD COLUMN     "pricingTier" TEXT,
ADD COLUMN     "quotedPrice" INTEGER;
