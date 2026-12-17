import OpenAI from "openai";
import { extractJsonFromResponse } from "./extract-json";

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});

export interface GeneratedShoppingList {
    title: string;
    items: {
        name: string;
        quantity: string;
        unit: string;
        /** Una de SHOPPING_CATEGORIES (sólo en listas generadas desde un plan). */
        category?: string;
    }[];
}

/** Categorías de la lista de compras del PDF del plan (diseño Canva), en orden. */
export const SHOPPING_CATEGORIES = [
    "Frutas",
    "Verduras y hortalizas",
    "Proteínas y huevos",
    "Lácteos",
    "Cereales y legumbres",
    "Despensa y extras",
] as const;

function normalizeCategory(value: unknown): string {
    const text = String(value ?? "").trim().toLowerCase();
    const match = SHOPPING_CATEGORIES.find((c) => c.toLowerCase() === text)
        ?? SHOPPING_CATEGORIES.find((c) => text && c.toLowerCase().startsWith(text.slice(0, 5)));
    return match ?? "Despensa y extras";
}

const SHOPPING_LIST_SYSTEM_PROMPT = `Sos un profesional de nutrición experto en planificación de compras. Tu rol es generar listas de compras organizadas y completas para pacientes.

Reglas:
- Agrupá alimentos por categoría (frutas, verduras, carnes, lácteos, granos, etc.)
- Incluí cantidades precisas
- Usá unidades métricas (g, ml, unidades)
- Evitá duplicados, consolidá cantidades
- Incluí alternativas cuando sea apropiado
- Respondé SOLO con JSON válido`;

export async function generateShoppingListFromPrompt(prompt: string, patientContext?: string): Promise<GeneratedShoppingList> {
    const userPrompt = `Generá una lista de compras con la siguiente descripción: "${prompt}"
${patientContext ? `\nContexto del paciente:\n${patientContext}` : ""}

Respondé con JSON con esta estructura exacta:
{
  "title": "Título de la lista",
  "items": [
    { "name": "Nombre del alimento", "quantity": "cantidad", "unit": "unidad" }
  ]
}`;

    const completion = await openai.chat.completions.create({
        model: "gpt-5.6-luna",
        messages: [
            { role: "system", content: SHOPPING_LIST_SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
        ],
        max_completion_tokens: 16000,
        response_format: { type: "json_object" },
    });

    const content = extractJsonFromResponse(completion.choices[0]?.message as any);
    if (!content) throw new Error("La IA no devolvió una respuesta válida");

    const parsed = JSON.parse(content) as GeneratedShoppingList;
    if (!parsed.items || !Array.isArray(parsed.items) || parsed.items.length === 0) {
        throw new Error("La respuesta de la IA no tiene la estructura esperada");
    }
    parsed.items = parsed.items
        .filter((item) => item && item.name)
        .map((item) => ({
            name: String(item.name).trim(),
            quantity: String(item.quantity ?? "").trim(),
            unit: String(item.unit ?? "").trim(),
            category: item.category ? normalizeCategory(item.category) : undefined,
        }));
    return parsed;
}

export async function generateShoppingListFromMealPlan(
    mealPlanData: { title: string; days: { meals: { foods: { name: string; quantity?: string | null; unit?: string | null }[] }[] }[] }
): Promise<GeneratedShoppingList> {
    const allFoods = mealPlanData.days
        .flatMap((day) => day.meals.flatMap((meal) => meal.foods))
        .map((f) => `${f.name} - ${[f.quantity, f.unit].filter(Boolean).join(" ")}`)
        .join("\n");

    const userPrompt = `A partir de los alimentos del siguiente plan alimentario SEMANAL, generá la lista de compras de la semana: sumá las cantidades de todas las comidas de los 7 días y consolidá alimentos iguales o equivalentes (ej. "Huevo" y "Huevos"; "Pan integral" y "Pan de salvado" pueden ir como "Pan integral y de salvado").

ALIMENTOS DEL PLAN (una línea por aparición):
${allFoods}

Reglas:
- "category" debe ser EXACTAMENTE una de: ${SHOPPING_CATEGORIES.map((c) => `"${c}"`).join(", ")}.
- Agrupá alimentos combinados del plan en un ítem razonable (ej. "Verduras varias (wok, salteadas)").
- "quantity" es el total semanal redondeado y legible; "unit" la unidad (g, kg, ml, L, unidades, claras). Pasá a kg o L desde 1000 g / 1000 ml (ej. "1,1" + "kg"). Los huevos van en unidades.
- No incluyas agua, sal ni especias.

Respondé con JSON con esta estructura exacta:
{
  "title": "Lista de compras - ${mealPlanData.title}",
  "items": [
    { "name": "Nombre del alimento", "quantity": "cantidad total", "unit": "unidad", "category": "Frutas" }
  ]
}`;

    const completion = await openai.chat.completions.create({
        model: "gpt-5.6-luna",
        messages: [
            { role: "system", content: SHOPPING_LIST_SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
        ],
        max_completion_tokens: 16000,
        response_format: { type: "json_object" },
    });

    const content = extractJsonFromResponse(completion.choices[0]?.message as any);
    if (!content) throw new Error("La IA no devolvió una respuesta válida");

    const parsed = JSON.parse(content) as GeneratedShoppingList;
    if (!parsed.items || !Array.isArray(parsed.items) || parsed.items.length === 0) {
        throw new Error("La respuesta de la IA no tiene la estructura esperada");
    }
    parsed.items = parsed.items
        .filter((item) => item && item.name)
        .map((item) => ({
            name: String(item.name).trim(),
            quantity: String(item.quantity ?? "").trim(),
            unit: String(item.unit ?? "").trim(),
            category: normalizeCategory(item.category),
        }));
    return parsed;
}
