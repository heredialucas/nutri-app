"use client";

import {
  generatePlanRecipeImage,
  generatePlanRecipes,
  generatePlanShoppingList,
  getPlanAssetStatus,
} from "@/app/actions/plan-assets";

export interface PlanAssetsResult {
  recipesCreated: number;
  imagesCreated: number;
  imagesFailed: number;
  shoppingListCreated: boolean;
  errors: string[];
}

/**
 * Prepara el material del PDF del plan: recetas vinculadas a comidas, sus fotos
 * IA y la lista de compras por categorías. Sólo completa lo que falta, salvo
 * `regenerateImages`, que vuelve a generar todas las fotos.
 * Un paso que falla no frena a los demás.
 */
export async function preparePlanAssets(
  planId: string,
  options: { regenerateImages?: boolean; onProgress?: (message: string) => void } = {},
): Promise<PlanAssetsResult> {
  const { regenerateImages = false, onProgress } = options;
  const result: PlanAssetsResult = { recipesCreated: 0, imagesCreated: 0, imagesFailed: 0, shoppingListCreated: false, errors: [] };
  const message = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

  const status = await getPlanAssetStatus(planId);

  const recipesStep = (async () => {
    if (!status.needsRecipes) return;
    onProgress?.("Creando recetas del plan…");
    try {
      const created = await generatePlanRecipes(planId);
      result.recipesCreated = created.length;
    } catch (error) {
      result.errors.push(message(error, "No se pudieron crear las recetas"));
    }
  })();

  const listStep = (async () => {
    if (!status.needsShoppingList) return;
    try {
      result.shoppingListCreated = Boolean(await generatePlanShoppingList(planId));
    } catch (error) {
      result.errors.push(message(error, "No se pudo crear la lista de compras"));
    }
  })();

  await recipesStep;

  const fresh = await getPlanAssetStatus(planId);
  const pending = fresh.recipes.filter((r) => regenerateImages || !r.hasImage);
  let done = 0;
  if (pending.length) onProgress?.(`Generando fotos de recetas (0/${pending.length})…`);

  let next = 0;
  const worker = async () => {
    while (next < pending.length) {
      const index = next++;
      try {
        const url = await generatePlanRecipeImage(pending[index].id, index);
        if (url) result.imagesCreated++;
        else result.imagesFailed++;
      } catch {
        result.imagesFailed++;
      }
      done++;
      onProgress?.(`Generando fotos de recetas (${done}/${pending.length})…`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, pending.length) }, worker));

  await listStep;
  return result;
}

export function describePlanAssetsResult(result: PlanAssetsResult): string {
  const parts: string[] = [];
  if (result.recipesCreated) parts.push(`${result.recipesCreated} recetas`);
  if (result.imagesCreated) parts.push(`${result.imagesCreated} fotos`);
  if (result.shoppingListCreated) parts.push("lista de compras");
  const summary = parts.length ? `Listo: ${parts.join(", ")}.` : "El plan ya tenía todo su material.";
  return result.imagesFailed ? `${summary} ${result.imagesFailed} foto(s) no se pudieron generar.` : summary;
}
