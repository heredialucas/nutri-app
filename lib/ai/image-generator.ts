import OpenAI from "openai";
import { CloudinaryService } from "@/services/cloudinary-service";

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});

/** Modelo de imagen configurable; por defecto el más reciente de OpenAI. */
const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2";

export interface RecipeImageInput {
    title: string;
    ingredients?: string[];
}

/**
 * Estilo fijo para que todas las fotos del plan se vean como una misma sesión,
 * igual que las del plan aprobado en Canva.
 */
function buildPrompt(recipe: RecipeImageInput, index: number): string {
    const background = index % 2 === 0
        ? "a dark slate stone table"
        : "a light warm off-white linen table";
    const ingredients = (recipe.ingredients ?? []).slice(0, 8).join(", ");
    return [
        `Professional editorial food photograph of "${recipe.title}", a healthy home-cooked Argentine dish.`,
        ingredients ? `Visible ingredients: ${ingredients}.` : "",
        `Served as a single generous portion on a round matte off-white ceramic plate or bowl, on ${background}.`,
        "Top-down 3/4 overhead angle, soft natural daylight, realistic textures, appetizing, minimal props (at most a fresh herb sprig or a linen napkin).",
        "The plate is centered and fully visible with some breathing room around it.",
        "No text, no labels, no logos, no hands, no people, no cutlery clutter, no watermark.",
    ].filter(Boolean).join(" ");
}

/**
 * Genera la foto de una receta y la sube a Cloudinary.
 * Devuelve la URL pública, o null si algo falla (la receta queda sin foto).
 */
export async function generateRecipeImage(recipe: RecipeImageInput, index = 0): Promise<string | null> {
    try {
        const response = await openai.images.generate({
            model: IMAGE_MODEL,
            prompt: buildPrompt(recipe, index),
            size: "1024x1024",
            quality: "medium",
            output_format: "jpeg",
            output_compression: 85,
            n: 1,
        });
        const b64 = response.data?.[0]?.b64_json;
        if (!b64) return null;

        const upload = await CloudinaryService.uploadImage(
            `data:image/jpeg;base64,${b64}`,
            "recipeImages",
        );
        return upload.success ? upload.url ?? null : null;
    } catch (error) {
        console.error(`No se pudo generar la imagen de "${recipe.title}":`, error);
        return null;
    }
}
