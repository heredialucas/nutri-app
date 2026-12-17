-- AlterTable
ALTER TABLE "meals" ADD COLUMN     "recipeId" UUID;

-- AlterTable
ALTER TABLE "shopping_list_items" ADD COLUMN     "category" TEXT;

-- AddForeignKey
ALTER TABLE "meals" ADD CONSTRAINT "meals_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "recipes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
