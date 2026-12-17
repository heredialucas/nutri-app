"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { getCurrentUser, hasPermission } from "@/lib/auth";
import { nutritionPlanService } from "@/services/nutrition-plan-service";
import { patientService } from "@/services/patient-service";
import { shoppingListService } from "@/services/shopping-list-service";
import { buildPatientContext } from "@/lib/ai/meal-plan-generator";
import { generateRecipesFromMealPlan } from "@/lib/ai/recipe-generator";
import { generateShoppingListFromMealPlan } from "@/lib/ai/shopping-list-generator";
import { generateRecipeImage } from "@/lib/ai/image-generator";
import { parseIngredients } from "@/lib/recipe-format";

/**
 * Material del PDF del plan (recetas vinculadas a comidas, fotos IA y lista de
 * compras por categorías). Cada paso es una acción corta para no superar el
 * timeout del proxy; el cliente los encadena (ver lib/plan-assets-client.ts).
 */

async function requireAuth(permission: string) {
    const user = await getCurrentUser();
    if (!user) throw new Error("No autenticado");
    if (!hasPermission(user, permission)) throw new Error("No tienes permisos para esta acción");
    return user;
}

async function loadPlan(planId: string) {
    const plan = await nutritionPlanService.getById(planId);
    if (!plan) throw new Error("Plan no encontrado");
    return plan;
}

function revalidatePlan(planId: string) {
    revalidatePath(`/dashboard/planes/${planId}`);
    revalidatePath("/dashboard/recetas");
    revalidatePath("/dashboard/listas-compras");
    revalidatePath("/paciente/dashboard/plan");
}

export interface PlanAssetStatus {
    needsRecipes: boolean;
    needsShoppingList: boolean;
    recipes: { id: string; title: string; hasImage: boolean }[];
}

export async function getPlanAssetStatus(planId: string): Promise<PlanAssetStatus> {
    await requireAuth("plans:read");
    const plan = await loadPlan(planId);
    const linked = plan.days.some((day) => day.meals.some((meal) => meal.recipeId));
    const lists = await shoppingListService.list({ nutritionPlanId: planId });
    const hasCategorizedList = lists.some((list) => list.items.some((item) => item.category));
    return {
        needsRecipes: !linked,
        needsShoppingList: !hasCategorizedList,
        recipes: plan.recipes.map((r) => ({ id: r.id, title: r.title, hasImage: Boolean(r.imageUrl) })),
    };
}

/** Genera recetas para las comidas principales y las vincula a cada comida. */
export async function generatePlanRecipes(planId: string): Promise<{ id: string; title: string }[]> {
    const user = await requireAuth("plans:update");
    if (!hasPermission(user, "recipes:create")) throw new Error("No tienes permisos para crear recetas");
    const plan = await loadPlan(planId);
    if (plan.days.some((day) => day.meals.some((meal) => meal.recipeId))) {
        return [];
    }

    const patientId = plan.patients[0]?.patientId;
    const patient = patientId ? await patientService.getById(patientId) : null;
    const batch = await generateRecipesFromMealPlan(
        {
            title: plan.title,
            days: plan.days.map((day) => ({
                dayOrder: day.dayOrder,
                label: day.label,
                meals: day.meals.map((meal) => ({
                    label: meal.label,
                    title: meal.title,
                    mealOrder: meal.mealOrder,
                    foods: meal.foods.map((f) => ({ name: f.name, quantity: f.quantity, unit: f.unit })),
                })),
            })),
        },
        patient ? buildPatientContext(patient) : undefined,
    );

    const mealIdByRef = new Map<string, string>();
    for (const day of plan.days) {
        for (const meal of day.meals) mealIdByRef.set(`${day.dayOrder}:${meal.mealOrder}`, meal.id);
    }

    const created: { id: string; title: string }[] = [];
    await prisma.$transaction(async (tx) => {
        for (const recipe of batch.recipes) {
            const mealIds = recipe.meals
                .map((ref) => mealIdByRef.get(`${ref.dayOrder}:${ref.mealOrder}`))
                .filter((id): id is string => Boolean(id));
            const row = await tx.recipe.create({
                data: {
                    professionalId: user.id,
                    nutritionPlanId: planId,
                    title: recipe.title,
                    description: recipe.description || null,
                    ingredients: recipe.ingredients || null,
                    instructions: recipe.instructions || null,
                },
            });
            if (mealIds.length) {
                await tx.meal.updateMany({ where: { id: { in: mealIds } }, data: { recipeId: row.id } });
            }
            created.push({ id: row.id, title: row.title });
        }
    });

    revalidatePlan(planId);
    return created;
}

/** Genera (o regenera) la foto IA de una receta y la guarda en Cloudinary. */
export async function generatePlanRecipeImage(recipeId: string, index = 0): Promise<string | null> {
    await requireAuth("recipes:update");
    const recipe = await prisma.recipe.findUnique({ where: { id: recipeId } });
    if (!recipe) throw new Error("Receta no encontrada");

    const url = await generateRecipeImage(
        { title: recipe.title, ingredients: parseIngredients(recipe.ingredients).map((i) => i.name) },
        index,
    );
    if (!url) return null;

    await prisma.recipe.update({ where: { id: recipeId }, data: { imageUrl: url } });
    if (recipe.nutritionPlanId) revalidatePlan(recipe.nutritionPlanId);
    return url;
}

/** Genera la lista de compras semanal por categorías y la vincula al plan. */
export async function generatePlanShoppingList(planId: string): Promise<{ id: string } | null> {
    await requireAuth("plans:create");
    const plan = await loadPlan(planId);
    const foods = plan.days.flatMap((d) => d.meals.flatMap((m) => m.foods));
    if (foods.length === 0) return null;

    const list = await generateShoppingListFromMealPlan({
        title: plan.title,
        days: plan.days.map((d) => ({
            meals: d.meals.map((m) => ({
                foods: m.foods.map((f) => ({ name: f.name, quantity: f.quantity, unit: f.unit })),
            })),
        })),
    });

    const created = await shoppingListService.create({
        title: list.title || `Lista de compras - ${plan.title}`,
        patientId: plan.patients[0]?.patientId,
        nutritionPlanId: planId,
        items: list.items.map((item) => ({
            name: item.name,
            quantity: item.quantity || undefined,
            unit: item.unit || undefined,
            category: item.category,
        })),
    });

    revalidatePlan(planId);
    return { id: created.id };
}
