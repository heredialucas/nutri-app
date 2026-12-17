import OpenAI from "openai";
import { extractJsonFromResponse } from "./extract-json";

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});

export interface GeneratedRecipe {
    title: string;
    description: string;
    ingredients: string;
    instructions: string;
}

export interface GeneratedRecipeBatch {
    recipes: GeneratedRecipe[];
}

const RECIPE_SYSTEM_PROMPT = `Sos un profesional de nutrición y chef especializado en cocina saludable. Tu rol es generar recetas nutritivas, sabrosas y accesibles.

Reglas:
- Usá ingredientes accesibles en supermercados argentinos
- Incluí cantidades precisas en gramos o ml
- Separá ingredientes uno por línea, con el formato "Nombre | cantidad"
- Las instrucciones deben ser claras: un paso por línea, sin numerar, con voseo rioplatense
- Considerá restricciones alimentarias del paciente
- Respondé SOLO con JSON válido`;

export async function generateRecipe(prompt: string, patientContext?: string): Promise<GeneratedRecipe> {
    const userPrompt = `Generá una receta saludable con la siguiente descripción: "${prompt}"
${patientContext ? `\nContexto del paciente:\n${patientContext}` : ""}

Respondé con JSON con esta estructura exacta:
{
  "title": "Nombre de la receta",
  "description": "Breve descripción de la receta",
  "ingredients": "Ingrediente 1 | cantidad\nIngrediente 2 | cantidad\nIngrediente 3 | cantidad",
  "instructions": "Primer paso.\nSegundo paso.\nTercer paso."
}`;

    const completion = await openai.chat.completions.create({
        model: "gpt-5.6-luna",
        messages: [
            { role: "system", content: RECIPE_SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
        ],
        max_completion_tokens: 16000,
        response_format: { type: "json_object" },
    });

    const content = extractJsonFromResponse(completion.choices[0]?.message as any);
    if (!content) throw new Error("La IA no devolvió una respuesta válida");

    const parsed = JSON.parse(content) as GeneratedRecipe;
    if (!parsed.title || !parsed.ingredients) {
        throw new Error("La respuesta de la IA no tiene la estructura esperada");
    }
    return parsed;
}

export interface PlanRecipeSource {
    title: string;
    days: {
        dayOrder?: number;
        label: string;
        meals: {
            label: string;
            title?: string | null;
            mealOrder?: number;
            foods: { name: string; quantity?: string | null; unit?: string | null }[];
        }[];
    }[];
}

export interface GeneratedPlanRecipe extends GeneratedRecipe {
    /** Comidas del plan que se preparan con esta receta (1-based). */
    meals: { dayOrder: number; mealOrder: number }[];
}

export interface GeneratedPlanRecipeBatch {
    recipes: GeneratedPlanRecipe[];
}

/** Comidas chicas (media mañana, colaciones) no llevan receta. */
function isMainMeal(meal: PlanRecipeSource["days"][number]["meals"][number]): boolean {
    return (meal.foods?.length ?? 0) >= 3 && !/media\s*ma[ñn]ana|colaci[óo]n/i.test(meal.label);
}

export async function generateRecipesFromMealPlan(
    mealPlanData: PlanRecipeSource,
    patientContext?: string
): Promise<GeneratedPlanRecipeBatch> {
    const mealsSummary = mealPlanData.days
        .flatMap((day, dayIndex) => {
            const dayOrder = day.dayOrder ?? dayIndex + 1;
            return day.meals.map((meal, mealIndex) => ({ day, dayOrder, meal, mealOrder: meal.mealOrder ?? mealIndex + 1 }));
        })
        .filter(({ meal }) => isMainMeal(meal))
        .map(({ day, dayOrder, meal, mealOrder }) =>
            `[día ${dayOrder}, comida ${mealOrder}] ${day.label} · ${meal.label}${meal.title ? ` — ${meal.title}` : ""}: ${meal.foods
                .map((f) => `${f.name} ${[f.quantity, f.unit].filter(Boolean).join(" ")}`.trim())
                .join(", ")}`
        )
        .join("\n");

    const userPrompt = `A partir del siguiente plan alimentario semanal, elegí entre 5 y 7 comidas principales (almuerzos y alguna cena) que realmente necesiten receta (preparaciones como tartas, guisos, tacos, salteados, pastas, bowls, omelettes rellenos). No elijas comidas que sean sólo alimentos sueltos.

Cada receta debe usar EXACTAMENTE los alimentos y cantidades de esa comida del plan (podés sumar agua, sal y especias). Si el mismo plato aparece en más de una comida del plan, hacé UNA sola receta y listá todas esas comidas en "meals". No repitas platos.

COMIDAS DEL PLAN (con su identificador [día, comida]):
${mealsSummary}
${patientContext ? `\nContexto del paciente:\n${patientContext}` : ""}

Reglas de formato:
- "title": nombre apetitoso y descriptivo del plato (ej. "Tarta integral de carne magra y vegetales").
- "ingredients": un ingrediente por línea con el formato "Nombre | cantidad" (ej. "Carne picada magra | 150 g"). Separá ingredientes combinados del plan (ej. "Cebolla y morrón 200 g" → "Cebolla | 120 g" y "Morrón | 80 g").
- "instructions": entre 5 y 7 pasos, uno por línea, sin numerar, en segunda persona con voseo rioplatense (ej. "Precalentá el horno a 200 °C."), con tiempos y temperaturas concretos.
- "meals": lista de { "dayOrder", "mealOrder" } de las comidas del plan a las que corresponde la receta.

Respondé con JSON con esta estructura exacta:
{
  "recipes": [
    {
      "title": "Nombre de la receta",
      "description": "Breve descripción (una oración)",
      "ingredients": "Ingrediente | 100 g\\nIngrediente | 15 ml",
      "instructions": "Primer paso.\\nSegundo paso.",
      "meals": [{ "dayOrder": 2, "mealOrder": 3 }]
    }
  ]
}`;

    const completion = await openai.chat.completions.create({
        model: "gpt-5.6-luna",
        messages: [
            { role: "system", content: RECIPE_SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
        ],
        max_completion_tokens: 32000,
        response_format: { type: "json_object" },
    });

    const content = extractJsonFromResponse(completion.choices[0]?.message as any);
    if (!content) throw new Error("La IA no devolvió una respuesta válida");

    const parsed = JSON.parse(content) as GeneratedPlanRecipeBatch;
    if (!parsed.recipes || !Array.isArray(parsed.recipes) || parsed.recipes.length === 0) {
        throw new Error("La respuesta de la IA no tiene la estructura esperada");
    }
    parsed.recipes = parsed.recipes
        .filter((r) => r && r.title)
        .map((r) => ({
            title: String(r.title).trim(),
            description: String(r.description ?? "").trim(),
            ingredients: String(r.ingredients ?? "").trim(),
            instructions: String(r.instructions ?? "").trim(),
            meals: (Array.isArray(r.meals) ? r.meals : [])
                .map((m) => ({ dayOrder: Number(m?.dayOrder), mealOrder: Number(m?.mealOrder) }))
                .filter((m) => Number.isInteger(m.dayOrder) && Number.isInteger(m.mealOrder)),
        }));
    return parsed;
}
