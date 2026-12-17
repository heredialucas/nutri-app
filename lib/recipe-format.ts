/**
 * Formato de recetas.
 *
 * Las recetas se guardan como texto (`Recipe.ingredients` / `Recipe.instructions`).
 * Las generadas por IA usan una línea por ingrediente con la forma `Nombre | 100 g`
 * y una línea por paso. Las recetas viejas o cargadas a mano pueden venir en texto
 * libre ("- 100 g de avena", "Paso 1: ..."), así que el parser es tolerante.
 */

export interface RecipeIngredient {
  name: string;
  quantity: string;
}

const BULLET = /^\s*(?:[-•*·–—]|\d+[.)])\s+/;
const QTY_UNIT = "(?:kg|g|gr|grs|gramos?|mg|ml|cc|l|lt|litros?|unidad(?:es)?|u|cdas?|cucharadas?|cditas?|cucharaditas?|tazas?|vasos?|fetas?|rebanadas?|pizcas?|dientes?|hojas?|ramitas?|latas?|potes?)";
const LEADING_QTY = new RegExp(`^((?:\\d+(?:[.,]\\d+)?(?:\\s*\\/\\s*\\d+)?|½|¼|¾)\\s*${QTY_UNIT}?\\.?)\\s+(?:de\\s+)?(.+)$`, "i");
const TRAILING_QTY = new RegExp(`^(.+?)[\\s:,(-]+((?:\\d+(?:[.,]\\d+)?(?:\\s*\\/\\s*\\d+)?|½|¼|¾)\\s*${QTY_UNIT}?\\.?\\)?)$`, "i");

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function lines(text?: string | null): string[] {
  return (text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function parseIngredients(text?: string | null): RecipeIngredient[] {
  return lines(text).map((raw) => {
    const line = raw.replace(BULLET, "").trim();

    const piped = line.split("|");
    if (piped.length >= 2) {
      return { name: capitalize(piped[0].trim()), quantity: piped.slice(1).join("|").trim() };
    }

    const leading = line.match(LEADING_QTY);
    if (leading) return { name: capitalize(leading[2].trim()), quantity: leading[1].trim() };

    const trailing = line.match(TRAILING_QTY);
    if (trailing) return { name: capitalize(trailing[1].trim()), quantity: trailing[2].replace(/\)$/, "").trim() };

    return { name: capitalize(line), quantity: "" };
  });
}

export function parseSteps(text?: string | null): string[] {
  return lines(text)
    .map((line) =>
      line
        .replace(/^\s*paso\s*\d+\s*[:.)-]?\s*/i, "")
        .replace(BULLET, "")
        .trim(),
    )
    .filter(Boolean);
}

export function formatIngredients(items: RecipeIngredient[]): string {
  return items.map((item) => (item.quantity ? `${item.name} | ${item.quantity}` : item.name)).join("\n");
}
