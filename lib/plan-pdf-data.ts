import type { PlanPdfInput } from "@/lib/plan-pdf";

/**
 * Arma el `PlanPdfInput` a partir de un plan de la base (con días, comidas,
 * alimentos, suplementos y recetas) y sus listas de compras.
 * Se usa en el dashboard y en el portal del paciente.
 */

type AnyPlan = Record<string, any>;
type ShoppingList = { createdAt?: Date | string; items: { name: string; quantity: string | null; unit: string | null; category: string | null }[] };

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

/** La lista más reciente con categorías; si no hay, la más reciente. */
export function pickPlanShoppingList(lists: ShoppingList[]): ShoppingList | null {
  const sorted = [...lists].sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());
  return sorted.find((l) => l.items.some((i) => i.category)) ?? sorted[0] ?? null;
}

export function toPlanPdfInput(
  plan: AnyPlan,
  options: { patientName: string; professionalName?: string | null; shoppingLists?: ShoppingList[] },
): PlanPdfInput {
  const list = pickPlanShoppingList(options.shoppingLists ?? []);
  return {
    title: plan.title,
    description: plan.description,
    patientName: options.patientName,
    professionalName: options.professionalName ?? null,
    calorieTarget: num(plan.calorieTarget),
    proteinTarget: num(plan.proteinTarget),
    carbTarget: num(plan.carbTarget),
    fatTarget: num(plan.fatTarget),
    tips: plan.tips,
    startDate: plan.startDate ? new Date(plan.startDate).toISOString() : null,
    days: (plan.days ?? []).map((d: AnyPlan) => ({
      label: d.label,
      meals: (d.meals ?? []).map((m: AnyPlan) => ({
        label: m.label,
        title: m.title,
        notes: m.notes,
        recipeId: m.recipeId ?? null,
        foods: (m.foods ?? []).map((f: AnyPlan) => ({
          name: f.name,
          quantity: f.quantity,
          unit: f.unit,
          equivalence: f.equivalence,
          notes: f.notes,
          calories: num(f.calories),
          protein: num(f.protein),
          carbs: num(f.carbs),
          fat: num(f.fat),
        })),
      })),
    })),
    supplements: (plan.supplements ?? []).map((s: AnyPlan) => ({
      name: s.name,
      dosage: s.dosage,
      timing: s.timing,
      frequency: s.frequency,
      notes: s.notes,
    })),
    recipes: (plan.recipes ?? []).map((r: AnyPlan) => ({
      id: r.id,
      title: r.title,
      ingredients: r.ingredients,
      instructions: r.instructions,
      imageUrl: r.imageUrl,
    })),
    shoppingList: list
      ? { items: list.items.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, category: i.category })) }
      : null,
  };
}
