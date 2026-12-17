import { jsPDF } from "jspdf";
import { PROFESSIONAL_BYLINE, PROFESSIONAL_LICENSE, PROFESSIONAL_NAME, PROFESSIONAL_TITLE } from "@/lib/branding";
import type { PlanPdfFonts } from "@/lib/pdf-fonts";
import { parseIngredients, parseSteps, type RecipeIngredient } from "@/lib/recipe-format";

/**
 * Plan alimentario en PDF con el diseño aprobado por Mauro en Canva
 * ("Plan Florencia León"): portada, resumen, semana de un vistazo, una página
 * por día, lista de compras por categorías, recetas con foto y cierre.
 *
 * `buildPlanPdf` no depende del navegador (fuentes, logos e imágenes se
 * inyectan); `generatePlanPdf` arma esas dependencias en el navegador y descarga.
 */

// ── Datos ─────────────────────────────────────────────────────────

export interface PlanFoodPdf {
  name: string;
  quantity?: string | null;
  unit?: string | null;
  equivalence?: string | null;
  notes?: string | null;
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
}

export interface PlanMealPdf {
  label: string;
  title?: string | null;
  notes?: string | null;
  recipeId?: string | null;
  foods?: PlanFoodPdf[];
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
}

export interface PlanDayPdf {
  label: string;
  meals?: PlanMealPdf[];
}

export interface PlanSupplementPdf {
  name: string;
  dosage?: string | null;
  timing?: string | null;
  frequency?: string | null;
  notes?: string | null;
}

export interface PlanRecipePdf {
  id?: string | null;
  title: string;
  ingredients?: string | null;
  instructions?: string | null;
  imageUrl?: string | null;
}

export interface PlanShoppingItemPdf {
  name: string;
  quantity?: string | null;
  unit?: string | null;
  category?: string | null;
}

export interface PlanPdfInput {
  title: string;
  description?: string | null;
  patientName: string;
  professionalName?: string | null;
  calorieTarget?: number | null;
  proteinTarget?: number | null;
  carbTarget?: number | null;
  fatTarget?: number | null;
  notes?: string | null;
  tips?: string | null;
  startDate?: string | null;
  days?: PlanDayPdf[];
  supplements?: PlanSupplementPdf[];
  recipes?: PlanRecipePdf[];
  shoppingList?: { items: PlanShoppingItemPdf[] } | null;
}

export interface PlanPdfDeps {
  registerFonts: (doc: jsPDF) => Promise<PlanPdfFonts>;
  /** Logo blanco (PNG data URL) para fondos oscuros. */
  loadLogo: () => Promise<string | null>;
  /** Foto fija de portada, recortada a `aspect` (ancho/alto). JPEG data URL. */
  loadCover: (aspect: number) => Promise<string | null>;
  /** Foto de receta recortada a `aspect` (ancho/alto). JPEG data URL o null. */
  loadImage: (url: string, aspect: number) => Promise<string | null>;
}

// ── Diseño ────────────────────────────────────────────────────────

type RGB = [number, number, number];
type FontKind = "body" | "bold" | "display" | "heavy";

const C = {
  dark: [30, 43, 22] as RGB, // #1E2B16
  bg: [244, 245, 239] as RGB, // #F4F5EF
  ink: [22, 26, 20] as RGB, // #161A14
  body: [80, 84, 78] as RGB,
  muted: [102, 102, 102] as RGB, // #666666
  label: [108, 116, 103] as RGB, // #6C7467
  olive: [74, 106, 31] as RGB, // #4A6A1F
  amber: [224, 165, 38] as RGB, // #E0A526
  blue: [91, 164, 207] as RGB, // #5BA4CF
  mint: [110, 231, 183] as RGB, // #6EE7B7 (texto sobre oscuro)
  mintDot: [52, 195, 143] as RGB, // #34C38F
  orange: [242, 107, 29] as RGB, // #F26B1D
  dayCol: [230, 234, 219] as RGB, // #E6EADB
  rowAlt: [250, 251, 247] as RGB, // #FAFBF7
  border: [222, 224, 216] as RGB,
  rowLine: [229, 231, 224] as RGB,
  footerLine: [222, 224, 214] as RGB,
  onDark: [214, 219, 210] as RGB,
  onDarkMuted: [163, 171, 160] as RGB,
  white: [255, 255, 255] as RGB,
};

const PAGE_W = 210;
const PAGE_H = 297;
const M = 14; // margen lateral
const RIGHT = PAGE_W - M;
const CONTENT_W = RIGHT - M;
const BOTTOM = 280; // límite inferior del contenido (pie en 283)
const COL_GAP = 6.9;
const COL_W = (CONTENT_W - COL_GAP) / 2;
const COL2_X = M + COL_W + COL_GAP;
const LOGO_ASPECT = 363 / 688;
const PT = 0.3528; // mm por punto

const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const NUMBER_WORDS = ["cero", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho"];
const SHOPPING_ORDER = ["Frutas", "Verduras y hortalizas", "Proteínas y huevos", "Cereales y legumbres", "Lácteos", "Despensa y extras"];

interface Ctx {
  doc: jsPDF;
  fonts: PlanPdfFonts;
  logo: string | null;
}

// ── Helpers ───────────────────────────────────────────────────────

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

function qty(food: { quantity?: string | null; unit?: string | null }): string {
  const q = str(food.quantity);
  const u = str(food.unit);
  if (!q) return u;
  if (!u || q.toLowerCase().endsWith(u.toLowerCase())) return q;
  return `${q} ${u}`;
}

function setFont(ctx: Ctx, kind: FontKind, size: number, color: RGB) {
  const { doc, fonts } = ctx;
  if (kind === "body") doc.setFont(fonts.body, "normal");
  else if (kind === "bold") doc.setFont(fonts.body, "bold");
  else if (kind === "display") doc.setFont(fonts.display, fonts.displayStyle);
  else doc.setFont(fonts.displayHeavy, fonts.displayHeavyStyle);
  doc.setFontSize(size);
  doc.setTextColor(...color);
}

function lineH(size: number, factor = 1.25) {
  return size * PT * factor;
}

function fill(doc: jsPDF, color: RGB) {
  doc.setFillColor(...color);
}

function eyebrow(ctx: Ctx, text: string, x: number, y: number, color: RGB, size = 7.5, align: "left" | "right" = "left") {
  setFont(ctx, "bold", size, color);
  ctx.doc.text(text.toUpperCase(), x, y, { charSpace: size * 0.11, align });
}

function wrap(ctx: Ctx, text: string, width: number): string[] {
  return ctx.doc.splitTextToSize(text, width) as string[];
}

function card(doc: jsPDF, x: number, y: number, w: number, h: number, r = 3.2, color: RGB = C.white, border: RGB | null = C.border) {
  fill(doc, color);
  if (border) {
    doc.setDrawColor(...border);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, y, w, h, r, r, "FD");
  } else {
    doc.roundedRect(x, y, w, h, r, r, "F");
  }
}

function pageBg(doc: jsPDF) {
  fill(doc, C.bg);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");
}

function addPage(ctx: Ctx) {
  ctx.doc.addPage();
  pageBg(ctx.doc);
}

function sectionHeader(ctx: Ctx, kicker: string, title: string, subtitle?: string | null): number {
  eyebrow(ctx, kicker, M, 16, C.olive);
  setFont(ctx, "display", 36, C.dark);
  ctx.doc.text(title, M, 33);
  if (!subtitle) return 42;
  setFont(ctx, "body", 9.5, C.muted);
  const lines = wrap(ctx, subtitle, CONTENT_W - 12);
  ctx.doc.text(lines, M, 41, { lineHeightFactor: 1.45 });
  return 41 + lines.length * lineH(9.5, 1.45);
}

function addLogo(ctx: Ctx, x: number, y: number, w: number) {
  if (!ctx.logo) return;
  try {
    ctx.doc.addImage(ctx.logo, "PNG", x, y, w, w * LOGO_ASPECT);
  } catch {
    // Sin logo el diseño sigue siendo legible.
  }
}

function dayName(label: string, index: number): string {
  const match = WEEKDAYS.find((d) => label.toLowerCase().includes(d.toLowerCase()))
    ?? WEEKDAYS.find((d) => label.toLowerCase().includes(d.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")));
  if (match) return match;
  const cleaned = label.replace(/^d[ií]a\s*\d+\s*[-–—:]\s*/i, "").trim();
  return cleaned || `Día ${index + 1}`;
}

function mealColor(label: string, index: number): RGB {
  const l = label.toLowerCase();
  if (l.includes("desayuno")) return C.amber;
  if (l.includes("media") || l.includes("colaci")) return C.mintDot;
  if (l.includes("almuerzo")) return C.olive;
  if (l.includes("merienda")) return C.blue;
  if (l.includes("cena")) return C.dark;
  return [C.amber, C.olive, C.blue, C.dark, C.mintDot][index % 5];
}

/** Comida chica (media mañana, colación): 1 o 2 alimentos, va en franja. */
function isSmallMeal(meal: PlanMealPdf): boolean {
  const n = meal.foods?.length ?? 0;
  return n > 0 && n <= 2;
}

function mealSummary(meal: PlanMealPdf): string {
  const foods = meal.foods ?? [];
  if (isSmallMeal(meal)) {
    const [first, second] = foods;
    const head = [str(first.name), qty(first)].filter(Boolean).join(" ");
    return second ? `${head} + ${str(second.name)}` : head;
  }
  return str(meal.title) || foods.map((f) => str(f.name)).filter(Boolean).join(", ");
}

function sentenceList(items: string[]): string {
  const clean = items.map((s, i) => (i === 0 ? s : s.toLowerCase()));
  if (clean.length <= 1) return clean.join("");
  return `${clean.slice(0, -1).join(", ")} y ${clean[clean.length - 1]}`;
}

function formatPct(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

function averageDaily(days: PlanDayPdf[], key: "calories" | "protein" | "carbs" | "fat"): number | null {
  const withData = days.filter((d) => (d.meals ?? []).some((m) => (m.foods ?? []).some((f) => typeof f[key] === "number")));
  if (!withData.length) return null;
  const total = withData.reduce(
    (sum, d) => sum + (d.meals ?? []).reduce((s, m) => s + (m.foods ?? []).reduce((t, f) => t + (Number(f[key]) || 0), 0), 0),
    0,
  );
  return Math.round(total / withData.length);
}

// ── Portada ───────────────────────────────────────────────────────

const COVER_SPLIT = 115.4;

async function drawCover(ctx: Ctx, data: PlanPdfInput, cover: string | null) {
  const { doc } = ctx;
  fill(doc, C.dark);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");
  if (cover) {
    try {
      doc.addImage(cover, "JPEG", COVER_SPLIT, 0, PAGE_W - COVER_SPLIT, PAGE_H);
    } catch {
      // Sin foto queda el fondo oscuro.
    }
  }

  addLogo(ctx, 17.5, 15, 44);

  setFont(ctx, "heavy", 108, C.white);
  doc.text("PLAN", M - 0.8, 123.5);
  const maxW = COVER_SPLIT - M - 10;
  let size = 51;
  setFont(ctx, "heavy", size, C.white);
  while (doc.getTextWidth("ALIMENTARIO") > maxW && size > 30) {
    size -= 1;
    doc.setFontSize(size);
  }
  doc.text("ALIMENTARIO", M - 0.4, 142);

  const subtitle = str(data.title) || "Plan semanal personalizado";
  setFont(ctx, "body", 12.5, C.mint);
  doc.text(wrap(ctx, subtitle, 80).slice(0, 3), M, 156, { lineHeightFactor: 1.45 });

  doc.setDrawColor(70, 84, 62);
  doc.setLineWidth(0.3);
  doc.line(M, 232.3, 92.5, 232.3);

  eyebrow(ctx, "Paciente", M, 240, C.onDarkMuted, 6.5);
  setFont(ctx, "display", 15, C.white);
  doc.text(wrap(ctx, str(data.patientName) || "Paciente", maxW)[0], M, 248);
  eyebrow(ctx, "Profesional", M, 256.3, C.onDarkMuted, 6.5);
  setFont(ctx, "display", 15, C.white);
  doc.text(str(data.professionalName) || PROFESSIONAL_NAME, M, 264.4);
  setFont(ctx, "body", 8, C.onDarkMuted);
  doc.text(`${PROFESSIONAL_TITLE} · ${PROFESSIONAL_LICENSE}`, M, 269.6);
}

// ── Tu plan, en simple ────────────────────────────────────────────

function drawDonut(ctx: Ctx, cx: number, cy: number, r0: number, r1: number, parts: { label: string; value: number; color: RGB }[]) {
  const { doc } = ctx;
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (total <= 0) return;
  const point = (r: number, a: number): [number, number] => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  let start = 0;
  for (const part of parts) {
    const sweep = (part.value / total) * Math.PI * 2;
    const steps = Math.max(8, Math.ceil(sweep / 0.04));
    const pts: [number, number][] = [];
    for (let i = 0; i <= steps; i++) pts.push(point(r1, start + (sweep * i) / steps));
    for (let i = steps; i >= 0; i--) pts.push(point(r0, start + (sweep * i) / steps));
    const rel = pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]]);
    fill(doc, part.color);
    doc.setDrawColor(...C.white);
    doc.setLineWidth(0.35);
    doc.lines(rel, pts[0][0], pts[0][1], [1, 1], "FD", true);

    const mid = start + sweep / 2;
    const [lx, ly] = point(r1 + 5.5, mid);
    const sin = Math.sin(mid);
    const align = Math.abs(sin) < 0.35 ? "center" : sin > 0 ? "left" : "right";
    const ty = Math.cos(mid) < -0.5 ? ly + 3 : Math.cos(mid) > 0.5 ? ly - 3.5 : ly - 0.5;
    setFont(ctx, "body", 8, C.ink);
    doc.text(part.label, lx, ty, { align });
    doc.text(formatPct((part.value / total) * 100), lx, ty + 3.4, { align });
    start += sweep;
  }
}

function drawOverview(ctx: Ctx, data: PlanPdfInput, mealLabels: string[], hasRecipes: boolean) {
  const { doc } = ctx;
  addPage(ctx);
  eyebrow(ctx, "Tu punto de partida", M, 16, C.olive);
  setFont(ctx, "display", 36, C.dark);
  doc.text("Tu plan, en simple", M, 33);

  const description = str(data.description)
    || "Plan semanal pensado para vos, con comidas prácticas y nutritivas. Las cantidades se ajustan según tu evolución y tu hambre.";
  setFont(ctx, "body", 10, C.ink);
  doc.text(wrap(ctx, description, 162).slice(0, 5), M, 42.5, { lineHeightFactor: 1.5 });

  // Objetivos diarios
  const days = data.days ?? [];
  const kcal = data.calorieTarget ?? averageDaily(days, "calories");
  const protein = data.proteinTarget ?? averageDaily(days, "protein");
  const carbs = data.carbTarget ?? averageDaily(days, "carbs");
  const fat = data.fatTarget ?? averageDaily(days, "fat");

  eyebrow(ctx, "Tus objetivos diarios", M, 76, C.label, 6.8);
  const gap = 4.3;
  const w = (CONTENT_W - gap * 3) / 4;
  const y = 79.4;
  const h = 27.2;
  const metrics: { label: string; value: number | null; unit: string; dot?: RGB }[] = [
    { label: "Energía", value: kcal, unit: "kcal" },
    { label: "Proteína", value: protein, unit: "g", dot: C.olive },
    { label: "Carbohidratos", value: carbs, unit: "g", dot: C.amber },
    { label: "Grasas", value: fat, unit: "g", dot: C.blue },
  ];
  metrics.forEach((m, i) => {
    const x = M + i * (w + gap);
    const dark = i === 0;
    card(doc, x, y, w, h, 3.2, dark ? C.dark : C.white, dark ? null : C.border);
    let lx = x + 4.2;
    if (m.dot) {
      fill(doc, m.dot);
      doc.circle(lx + 0.9, y + 6.4, 1.05, "F");
      lx += 3.6;
    }
    setFont(ctx, "body", 8.5, dark ? C.onDark : C.ink);
    doc.text(m.label, lx, y + 7.4);
    const value = m.value != null ? String(Math.round(m.value)) : "—";
    setFont(ctx, "heavy", 34, dark ? C.white : C.ink);
    doc.text(value, x + 4.2, y + 21.6);
    const vw = doc.getTextWidth(value);
    if (m.value != null) {
      setFont(ctx, "body", dark ? 11 : 10, dark ? C.mint : C.muted);
      doc.text(m.unit, x + 4.2 + vw + 2.6, y + (dark ? 18.6 : 18));
    }
  });

  // Donut de macros
  const cy0 = 114.2;
  card(doc, M, cy0, 87.4, 89.4, 4);
  setFont(ctx, "bold", 10, C.ink);
  doc.text("Cómo se reparten tus macros", M + 5.8, cy0 + 7.7);
  setFont(ctx, "body", 7.8, C.muted);
  doc.text("En gramos por día", M + 5.8, cy0 + 11.8);
  if (protein && carbs && fat) {
    drawDonut(ctx, M + 43.7, cy0 + 56, 14.6, 29.6, [
      { label: "Proteína", value: protein, color: C.olive },
      { label: "Carbohidratos", value: carbs, color: C.amber },
      { label: "Grasas", value: fat, color: C.blue },
    ]);
  } else {
    setFont(ctx, "body", 8.5, C.muted);
    doc.text("Sin objetivos de macronutrientes cargados.", M + 43.7, cy0 + 50, { align: "center" });
  }

  // Cómo leer tu plan
  const sx = 108.5;
  eyebrow(ctx, "Cómo leer tu plan", sx, 117.3, C.label, 6.8);
  const n = mealLabels.length;
  const steps = [
    {
      title: `Cada día, ${NUMBER_WORDS[n] ?? n} ${n === 1 ? "comida" : "comidas"}`,
      text: mealLabels.length ? `${sentenceList(mealLabels)}.` : "Tus comidas del día.",
    },
    { title: "Cantidad y equivalencia", text: "La cantidad es el peso o volumen; la equivalencia te lo traduce a medidas caseras." },
    { title: "Indicaciones", text: "Pistas de cocción o combinación, en gris debajo de cada alimento." },
    ...(hasRecipes ? [{ title: "Recetas", text: "Las comidas con receta llevan una etiqueta que te lleva directo a ella." }] : []),
  ];
  steps.forEach((step, i) => {
    const top = 124.3 + i * 20;
    fill(doc, C.dark);
    doc.circle(sx + 3.9, top, 3.9, "F");
    setFont(ctx, "display", 10, C.mint);
    doc.text(String(i + 1), sx + 3.9, top + 1.3, { align: "center" });
    setFont(ctx, "bold", 10, C.ink);
    doc.text(step.title, sx + 11.7, top - 0.6);
    setFont(ctx, "body", 8.2, C.muted);
    doc.text(wrap(ctx, step.text, 75).slice(0, 2), sx + 11.7, top + 4.4, { lineHeightFactor: 1.45 });
  });

  // Tarjeta de cierre de la página
  const by = 211.5;
  card(doc, M, by, CONTENT_W, 58.5, 4, C.dark, null);
  setFont(ctx, "display", 25, C.white);
  doc.text("Vamos paso a paso, juntos", M + 8.6, by + 15.8);
  setFont(ctx, "body", 9.8, C.onDark);
  doc.text(
    wrap(ctx, "Este plan es orientativo y está pensado para vos. Si algo no te cierra, te queda con hambre o querés cambiar una comida, avisame y lo ajustamos según cómo vayas evolucionando.", 88),
    M + 8.6,
    by + 22.6,
    { lineHeightFactor: 1.55 },
  );
  addLogo(ctx, 140.8, by + 14.5, 43.6);
}

// ── Tu semana de un vistazo ───────────────────────────────────────

function columnsFor(days: PlanDayPdf[]): string[] {
  const cols: string[] = [];
  const seen = new Set<string>();
  const ordered = [...days].sort((a, b) => (b.meals?.length ?? 0) - (a.meals?.length ?? 0));
  for (const day of ordered) {
    for (const meal of day.meals ?? []) {
      const key = str(meal.label).toLowerCase();
      if (key && !seen.has(key)) {
        seen.add(key);
        cols.push(str(meal.label));
      }
    }
  }
  // Mantener el orden del día más completo.
  const reference = ordered[0]?.meals?.map((m) => str(m.label).toLowerCase()) ?? [];
  return cols.sort((a, b) => {
    const ia = reference.indexOf(a.toLowerCase());
    const ib = reference.indexOf(b.toLowerCase());
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
}

function drawWeekSummary(ctx: Ctx, days: PlanDayPdf[]) {
  const { doc } = ctx;
  addPage(ctx);
  sectionHeader(ctx, "Resumen semanal", "Tu semana de un vistazo", "Todo lo que vas a comer, en una sola hoja. El detalle de cantidades está en la página de cada día.");

  const cols = columnsFor(days);
  const top = 52.8;
  const rowH = Math.min(25.8, (259 - top) / (days.length + 1));
  const dayW = 23;
  const colW = (CONTENT_W - dayW) / Math.max(1, cols.length);
  const cellSize = cols.length > 5 ? 7.2 : 7.8;

  fill(doc, C.dark);
  doc.rect(M, top, CONTENT_W, rowH, "F");
  const headers = ["Día", ...cols];
  const headSize = cols.length > 5 ? 6 : 6.8;
  const headSpace = cols.length > 5 ? 0.25 : 0.7;
  headers.forEach((label, i) => {
    const x = i === 0 ? M + 3.4 : M + dayW + (i - 1) * colW + 3.4;
    setFont(ctx, "bold", headSize, C.white);
    const maxW = (i === 0 ? dayW : colW) - 5;
    // Se corta por palabras, contando el espaciado entre letras.
    const lines: string[] = [];
    for (const word of label.toUpperCase().split(/\s+/)) {
      const last = lines[lines.length - 1];
      const width = (t: string) => doc.getTextWidth(t) + headSpace * t.length;
      if (last && width(`${last} ${word}`) <= maxW) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    const lh = lineH(headSize, 1.3);
    doc.text(lines, x, top + rowH / 2 - ((lines.length - 1) * lh) / 2 + 1, { charSpace: headSpace, lineHeightFactor: 1.3 });
  });

  days.forEach((day, d) => {
    const y = top + rowH * (d + 1);
    fill(doc, d % 2 === 0 ? C.white : C.rowAlt);
    doc.rect(M + dayW, y, CONTENT_W - dayW, rowH, "F");
    fill(doc, C.dayCol);
    doc.rect(M, y, dayW, rowH, "F");
    setFont(ctx, "display", 11.5, C.dark);
    doc.text(dayName(str(day.label), d), M + 3.4, y + rowH / 2 + 1.4);

    const byLabel = new Map((day.meals ?? []).map((m) => [str(m.label).toLowerCase(), m]));
    cols.forEach((col, c) => {
      const meal = byLabel.get(col.toLowerCase());
      if (!meal) return;
      setFont(ctx, "body", cellSize, C.ink);
      const lines = wrap(ctx, mealSummary(meal), colW - 6.5).slice(0, 4);
      const lh = lineH(cellSize, 1.4);
      doc.text(lines, M + dayW + c * colW + 3.4, y + rowH / 2 - ((lines.length - 1) * lh) / 2 + 1, { lineHeightFactor: 1.4 });
    });
  });
}

// ── Página de cada día ────────────────────────────────────────────

interface MealCardLayout {
  labelY: number;
  titleY: number;
  headY: number;
  lineY: number;
  labelSize: number;
}

function cardLayout(h: number): MealCardLayout {
  return h >= 90
    ? { labelY: 8.9, titleY: 13.9, headY: 28.2, lineY: 33.6, labelSize: 15 }
    : { labelY: 7.6, titleY: 12.2, headY: 19.6, lineY: 23, labelSize: 13.5 };
}

function drawStrip(ctx: Ctx, meal: PlanMealPdf, index: number, y: number) {
  const { doc } = ctx;
  const h = 17.3;
  card(doc, M, y, CONTENT_W, h, 3.2);
  fill(doc, mealColor(meal.label, index));
  doc.circle(M + 5.8, y + h / 2, 1.3, "F");
  setFont(ctx, "display", 13, C.dark);
  doc.text(wrap(ctx, str(meal.label).toUpperCase(), 36)[0], M + 9.3, y + h / 2 + 1.6);
  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.3);
  doc.line(M + 49.4, y + 4, M + 49.4, y + h - 4);
  (meal.foods ?? []).slice(0, 2).forEach((food, i) => {
    const x = M + 52.2 + i * 65.8;
    setFont(ctx, "bold", 8.2, C.ink);
    const name = wrap(ctx, str(food.name), 44)[0] ?? "";
    doc.text(name, x, y + 6.4);
    const amount = qty(food);
    if (amount) doc.text(amount, x + doc.getTextWidth(name) + 2.2, y + 6.4);
    setFont(ctx, "body", 7.5, C.muted);
    const detail = [str(food.equivalence), str(food.notes)].filter(Boolean).join(" · ");
    if (detail) doc.text(wrap(ctx, detail, 60)[0], x, y + 11.6);
  });
}

function drawMealCard(ctx: Ctx, meal: PlanMealPdf, index: number, x: number, y: number, w: number, h: number, recipePage: number | null) {
  const { doc } = ctx;
  const L = cardLayout(h);
  card(doc, x, y, w, h, 3.2);

  fill(doc, mealColor(meal.label, index));
  doc.circle(x + 5.6, y + L.labelY - 1.6, 1.3, "F");
  setFont(ctx, "display", L.labelSize, C.dark);
  doc.text(wrap(ctx, str(meal.label).toUpperCase(), w - 40)[0], x + 9.1, y + L.labelY);
  if (recipePage) {
    setFont(ctx, "bold", 7.4, C.orange);
    doc.text(`Receta · pág. ${recipePage}`, x + w - 4.3, y + L.labelY - 2.3, { align: "right" });
  }
  if (str(meal.title)) {
    setFont(ctx, "body", 9, C.ink);
    doc.text(wrap(ctx, str(meal.title), w - 10)[0], x + 4.3, y + L.titleY);
  }

  const tx = x + 3.3;
  const tw = w - 6.6;
  const colQty = x + 40.3;
  const colEq = x + 58;
  const headY = y + L.headY;
  setFont(ctx, "body", 6.3, C.label);
  doc.text("ALIMENTO", x + 6.3, headY, { charSpace: 0.6 });
  doc.text("CANT.", colQty, headY, { charSpace: 0.6 });
  doc.text("EQUIVALENCIA", colEq, headY, { charSpace: 0.6 });
  doc.setDrawColor(...C.dark);
  doc.setLineWidth(0.45);
  doc.line(tx, y + L.lineY, tx + tw, y + L.lineY);

  const foods = meal.foods ?? [];
  if (!foods.length) {
    setFont(ctx, "body", 8, C.muted);
    doc.text("Sin alimentos cargados", x + 6.3, y + L.lineY + 7);
    return;
  }
  const rowsTop = y + L.lineY;
  const rowsH = y + h - 3.4 - rowsTop;
  const rowH = rowsH / foods.length;
  const dense = rowH < 9.5;
  const nameSize = dense ? 7.4 : 8;
  const noteSize = dense ? 5.9 : 6.3;
  foods.forEach((food, i) => {
    const ry = rowsTop + i * rowH;
    setFont(ctx, "bold", nameSize, C.ink);
    const nameLines = wrap(ctx, str(food.name), colQty - (x + 6.3) - 2.5).slice(0, 2);
    setFont(ctx, "body", noteSize, C.muted);
    const noteLines = str(food.notes) ? wrap(ctx, str(food.notes), colQty - (x + 6.3) - 2.5).slice(0, dense ? 1 : 2) : [];
    const nameLh = lineH(nameSize, 1.2);
    const noteLh = lineH(noteSize, 1.2);
    const blockH = nameLines.length * nameLh + noteLines.length * noteLh;
    let cy = ry + rowH / 2 - blockH / 2 + nameLh * 0.78;
    setFont(ctx, "bold", nameSize, C.ink);
    doc.text(nameLines, x + 6.3, cy, { lineHeightFactor: 1.2 });
    cy += nameLines.length * nameLh;
    if (noteLines.length) {
      setFont(ctx, "body", noteSize, C.muted);
      doc.text(noteLines, x + 6.3, cy - nameLh * 0.78 + noteLh * 0.82, { lineHeightFactor: 1.2 });
    }

    setFont(ctx, "bold", nameSize, C.ink);
    doc.text(wrap(ctx, qty(food), colEq - colQty - 2)[0] ?? "", colQty, ry + rowH / 2 + nameLh * 0.32);
    setFont(ctx, "body", nameSize, C.ink);
    const eq = wrap(ctx, str(food.equivalence), x + w - 4 - colEq).slice(0, 3);
    const eqLh = lineH(nameSize, 1.2);
    doc.text(eq, colEq, ry + rowH / 2 - ((eq.length - 1) * eqLh) / 2 + nameLh * 0.32, { lineHeightFactor: 1.2 });

    doc.setDrawColor(...C.rowLine);
    doc.setLineWidth(0.2);
    doc.line(tx, ry + rowH, tx + tw, ry + rowH);
  });
}

function drawDay(ctx: Ctx, day: PlanDayPdf, dayIndex: number, totalDays: number, recipePageFor: (meal: PlanMealPdf) => number | null) {
  const { doc } = ctx;
  addPage(ctx);
  fill(doc, C.dark);
  doc.rect(0, 0, PAGE_W, 44.4, "F");
  eyebrow(ctx, `Día ${dayIndex + 1} de ${totalDays}`, M, 14.2, C.mint, 7.5);
  const name = dayName(str(day.label), dayIndex).toUpperCase();
  let size = 62;
  setFont(ctx, "heavy", size, C.white);
  while (doc.getTextWidth(name) > 135 && size > 34) {
    size -= 2;
    doc.setFontSize(size);
  }
  doc.text(name, M - 0.6, 37.6);
  addLogo(ctx, 158.5, 11.5, 34.8);
  const meals = day.meals ?? [];
  setFont(ctx, "body", 7.5, C.onDarkMuted);
  doc.text(`${meals.length} ${meals.length === 1 ? "comida" : "comidas"} · plan semanal`, RIGHT, 35.5, { align: "right" });

  let y = 48.7;
  const strips = meals.filter(isSmallMeal);
  const mains = meals.filter((m) => !isSmallMeal(m));
  for (const meal of strips) {
    drawStrip(ctx, meal, meals.indexOf(meal), y);
    y += 17.3 + 3.2;
  }
  if (!mains.length) return;

  const rows = Math.ceil(mains.length / 2);
  const gap = 3.5;
  const h = (BOTTOM - y - gap * (rows - 1)) / rows;
  mains.forEach((meal, i) => {
    const row = Math.floor(i / 2);
    const col = i % 2;
    drawMealCard(ctx, meal, meals.indexOf(meal), col === 0 ? M : COL2_X, y + row * (h + gap), COL_W, h, recipePageFor(meal));
  });
}

// ── Lista de compras ──────────────────────────────────────────────

interface ShoppingCard {
  title: string;
  items: PlanShoppingItemPdf[];
  h: number;
}

const SHOP_ROW = 5.6;

function shoppingCards(items: PlanShoppingItemPdf[]): ShoppingCard[] {
  const groups = new Map<string, PlanShoppingItemPdf[]>();
  for (const item of items) {
    const cat = str(item.category) || "Otros";
    groups.set(cat, [...(groups.get(cat) ?? []), item]);
  }
  const order = [...SHOPPING_ORDER, ...[...groups.keys()].filter((k) => !SHOPPING_ORDER.includes(k))];
  return order
    .filter((k) => groups.get(k)?.length)
    .map((title) => {
      const list = groups.get(title)!;
      return { title, items: list, h: 14 + list.length * SHOP_ROW + 3.6 };
    });
}

/** Ubica las tarjetas en 2 columnas (la más corta primero). Devuelve página relativa y posición. */
function layoutShopping(cards: ShoppingCard[], startY: number) {
  const placed: { card: ShoppingCard; page: number; col: number; y: number }[] = [];
  let page = 0;
  let cols = [startY, startY];
  let last = 1;
  for (const c of cards) {
    let col = cols[0] === cols[1] ? 1 - last : cols[0] < cols[1] ? 0 : 1;
    if (cols[col] + c.h > BOTTOM) {
      const other = 1 - col;
      if (cols[other] + c.h <= BOTTOM) col = other;
      else {
        page++;
        cols = [20, 20];
        col = 0;
      }
    }
    placed.push({ card: c, page, col, y: cols[col] });
    cols[col] += c.h + 4;
    last = col;
  }
  return { placed, pages: page + 1 };
}

const SHOPPING_TOP = 57.8;

function drawShoppingList(ctx: Ctx, items: PlanShoppingItemPdf[]) {
  const { doc } = ctx;
  addPage(ctx);
  sectionHeader(
    ctx,
    "Para tu semana",
    "Lista de compras",
    "Es el total de la semana, sumando todas las comidas del plan. Son cantidades aproximadas: restá lo que ya tengas en casa y comprá según el formato de cada producto.",
  );
  const { placed } = layoutShopping(shoppingCards(items), SHOPPING_TOP);
  let currentPage = 0;
  for (const p of placed) {
    if (p.page !== currentPage) {
      addPage(ctx);
      currentPage = p.page;
    }
    const x = p.col === 0 ? M : COL2_X;
    card(doc, x, p.y, COL_W, p.card.h, 4);
    setFont(ctx, "display", 15, C.dark);
    doc.text(p.card.title.toUpperCase(), x + 4.7, p.y + 9.6);
    p.card.items.forEach((item, i) => {
      const iy = p.y + 15.5 + i * SHOP_ROW;
      doc.setDrawColor(...C.olive);
      doc.setLineWidth(0.35);
      doc.roundedRect(x + 4.7, iy - 2.4, 2.9, 2.9, 0.7, 0.7, "S");
      const amount = qty(item);
      setFont(ctx, "bold", 7.8, C.ink);
      const amountW = amount ? doc.getTextWidth(amount) : 0;
      if (amount) doc.text(amount, x + COL_W - 4.5, iy, { align: "right" });
      setFont(ctx, "body", 7.8, C.ink);
      doc.text(wrap(ctx, str(item.name), COL_W - 14.5 - amountW - 3)[0] ?? "", x + 10.1, iy);
    });
  }
}

// ── Recetas ───────────────────────────────────────────────────────

interface RecipeBlock {
  recipe: PlanRecipePdf;
  number: number;
  image: string | null;
  imageLeft: boolean;
  ingredients: RecipeIngredient[];
  steps: string[];
  titleLines: string[];
  stepLines: string[][];
  height: number;
}

const IMG_W = 79.4;
const IMG_H = 61;
const IMG_ASPECT = IMG_W / IMG_H;
const STEP_SIZE = 7.7;
const STEP_LH = 3.85;
const STEP_GAP = 6.3;
const PREP_AFTER_IMAGE = 18;
const PREP_AFTER_INGREDIENTS = 6.6;
const RECIPE_TOP = 12.7;
const RECIPE_GAP = 11;

function textColumn(block: { image: string | null; imageLeft: boolean }) {
  if (!block.image) return { x: M, w: CONTENT_W };
  return block.imageLeft ? { x: 88.3, w: RIGHT - 88.3 } : { x: M, w: 121.7 - M };
}

function stepColumns(n: number) {
  const left = Math.ceil(n / 2);
  return [
    { from: 0, to: left, x: M },
    { from: left, to: n, x: 108.6 },
  ];
}

function measureRecipe(ctx: Ctx, block: Omit<RecipeBlock, "titleLines" | "stepLines" | "height">): RecipeBlock {
  const col = textColumn(block);
  setFont(ctx, "display", 22, C.dark);
  const titleLines = wrap(ctx, block.recipe.title, col.w).slice(0, 3);
  setFont(ctx, "body", STEP_SIZE, C.ink);
  const stepLines = block.steps.map((s) => wrap(ctx, s, 74));
  const titleEnd = 11.9 + (titleLines.length - 1) * 6.9;
  const ingEnd = titleEnd + 12.9 + 5.6 + block.ingredients.length * 5;
  const prepY = Math.max(block.image ? IMG_H + PREP_AFTER_IMAGE : 0, ingEnd + PREP_AFTER_INGREDIENTS);
  const colsH = stepColumns(block.steps.length).map((c) =>
    stepLines.slice(c.from, c.to).reduce((h, lines, i, all) => h + lines.length * STEP_LH + (i < all.length - 1 ? STEP_GAP : 0), 0),
  );
  const height = prepY + 7.5 + Math.max(0, ...colsH);
  return { ...block, titleLines, stepLines, height };
}

function drawRecipe(ctx: Ctx, block: RecipeBlock, top: number) {
  const { doc } = ctx;
  const col = textColumn(block);
  if (block.image) {
    try {
      doc.addImage(block.image, "JPEG", block.imageLeft ? 0 : PAGE_W - IMG_W, top, IMG_W, IMG_H);
    } catch {
      // Sin foto sigue el texto.
    }
  }
  eyebrow(ctx, `Receta ${block.number}`, col.x, top + 1.8, C.olive);
  setFont(ctx, "display", 22, C.dark);
  doc.text(block.titleLines, col.x, top + 11.9, { lineHeightFactor: 1.1 });
  const titleEnd = top + 11.9 + (block.titleLines.length - 1) * 6.9;

  let iy = titleEnd + 12.9;
  eyebrow(ctx, "Ingredientes", col.x, iy, C.label, 6.8);
  iy += 5.6;
  block.ingredients.forEach((ing) => {
    setFont(ctx, "bold", 8, C.ink);
    if (ing.quantity) doc.text(ing.quantity, col.x + col.w, iy, { align: "right" });
    const qw = ing.quantity ? doc.getTextWidth(ing.quantity) + 3 : 0;
    setFont(ctx, "body", 8, C.ink);
    doc.text(wrap(ctx, ing.name, col.w - qw)[0] ?? "", col.x, iy);
    doc.setDrawColor(...C.rowLine);
    doc.setLineWidth(0.2);
    doc.line(col.x, iy + 1.9, col.x + col.w, iy + 1.9);
    iy += 5;
  });

  const prepY = top + Math.max(block.image ? IMG_H + PREP_AFTER_IMAGE : 0, iy - top + PREP_AFTER_INGREDIENTS);
  eyebrow(ctx, "Preparación", M, prepY, C.label, 6.8);
  for (const c of stepColumns(block.steps.length)) {
    let sy = prepY + 7.5;
    for (let i = c.from; i < c.to; i++) {
      fill(doc, C.olive);
      doc.circle(c.x + 2.7, sy - 1.1, 2.7, "F");
      setFont(ctx, "display", 7.5, C.white);
      doc.text(String(i + 1), c.x + 2.7, sy - 0.1, { align: "center" });
      setFont(ctx, "body", STEP_SIZE, C.ink);
      doc.text(block.stepLines[i], c.x + 8.6, sy, { lineHeightFactor: STEP_LH / (STEP_SIZE * PT) });
      sy += STEP_GAP + block.stepLines[i].length * STEP_LH;
    }
  }
}

/** Distribuye las recetas en páginas (dos por página cuando entran). */
function layoutRecipes(blocks: RecipeBlock[]) {
  const pages: { block: RecipeBlock; top: number; page: number }[] = [];
  let page = -1;
  let y = 0;
  for (const block of blocks) {
    const top = y + RECIPE_GAP;
    if (page < 0 || top + block.height > BOTTOM) {
      page++;
      pages.push({ block, top: RECIPE_TOP, page });
      y = RECIPE_TOP + block.height;
    } else {
      pages.push({ block, top, page });
      y = top + block.height;
    }
  }
  return { placed: pages, end: y, pages: page + 1 };
}

// ── Suplementos, tips y cierre ────────────────────────────────────

function drawSupplementsAndTips(ctx: Ctx, data: PlanPdfInput): number {
  const { doc } = ctx;
  addPage(ctx);
  let y = sectionHeader(ctx, "Para acompañar tu plan", "Suplementos y consejos") + 4;
  const supplements = data.supplements ?? [];
  if (supplements.length) {
    eyebrow(ctx, "Suplementos", M, y, C.label, 6.8);
    y += 4;
    for (const s of supplements) {
      const meta = [s.dosage, s.timing, s.frequency].map(str).filter(Boolean).join(" · ");
      setFont(ctx, "body", 8.2, C.muted);
      const notes = str(s.notes) ? wrap(ctx, str(s.notes), CONTENT_W - 12) : [];
      const h = 11 + (meta ? 4.5 : 0) + notes.length * 4;
      if (y + h > BOTTOM) {
        addPage(ctx);
        y = 20;
      }
      card(doc, M, y, CONTENT_W, h, 3.2);
      setFont(ctx, "display", 13, C.dark);
      doc.text(str(s.name).toUpperCase(), M + 5, y + 7.5);
      let ty = y + 7.5;
      if (meta) {
        ty += 4.6;
        setFont(ctx, "bold", 8.2, C.olive);
        doc.text(meta, M + 5, ty);
      }
      if (notes.length) {
        setFont(ctx, "body", 8.2, C.muted);
        doc.text(notes, M + 5, ty + 4.4, { lineHeightFactor: 1.4 });
      }
      y += h + 3.5;
    }
    y += 4;
  }

  const tips = str(data.tips).split("\n").map((t) => t.trim()).filter(Boolean);
  if (tips.length) {
    if (y + 20 > BOTTOM) {
      addPage(ctx);
      y = 20;
    }
    eyebrow(ctx, "Consejos", M, y, C.label, 6.8);
    y += 7;
    for (const tip of tips) {
      setFont(ctx, "body", 9, C.ink);
      const lines = wrap(ctx, tip.replace(/^[-•*]\s*/, ""), CONTENT_W - 10);
      if (y + lines.length * 4.6 > BOTTOM) {
        addPage(ctx);
        y = 20;
      }
      fill(doc, C.mintDot);
      doc.circle(M + 1.6, y - 1.2, 1.1, "F");
      doc.text(lines, M + 6, y, { lineHeightFactor: 1.5 });
      y += lines.length * 4.8 + 3;
    }
  }
  return y;
}

const CLOSING_H = 108.3;

function drawClosing(ctx: Ctx, y: number) {
  const { doc } = ctx;
  card(doc, M, y, CONTENT_W, CLOSING_H, 4, C.dark, null);
  addLogo(ctx, 26, y + 11.5, 52);
  setFont(ctx, "display", 27, C.white);
  doc.text(["Gracias por confiar", "en este proceso"], M + 8.6, y + 63.5, { lineHeightFactor: 1.08 });
  eyebrow(ctx, "Recordá", 111, y + 13.5, C.mint, 7);
  setFont(ctx, "body", 9.4, C.onDark);
  const p1 = wrap(ctx, "Este plan es una orientación alimentaria personalizada y no reemplaza la evaluación profesional.", 76);
  const p2 = wrap(ctx, "Las cantidades se revisan según tu evolución: contame cómo te sentís, cómo comés y cómo dormís, y lo vamos ajustando juntos.", 76);
  const lh = 5.1;
  doc.text(p1, 111, y + 21.5, { lineHeightFactor: 1.6 });
  doc.text(p2, 111, y + 21.5 + p1.length * lh + 5, { lineHeightFactor: 1.6 });
}

function drawFooters(ctx: Ctx) {
  const { doc } = ctx;
  const total = doc.getNumberOfPages();
  for (let page = 2; page <= total; page++) {
    doc.setPage(page);
    doc.setDrawColor(...C.footerLine);
    doc.setLineWidth(0.3);
    doc.line(M, 283.3, RIGHT, 283.3);
    setFont(ctx, "body", 6.8, C.muted);
    doc.text(PROFESSIONAL_BYLINE, M, 287.6);
    doc.text(`Página ${page}`, RIGHT, 287.6, { align: "right" });
  }
}

// ── Generador ─────────────────────────────────────────────────────

/** Orden de recetas: por primera aparición en el plan; luego las no vinculadas. */
function orderRecipes(recipes: PlanRecipePdf[], days: PlanDayPdf[]): PlanRecipePdf[] {
  const firstUse = new Map<string, number>();
  let n = 0;
  for (const day of days) for (const meal of day.meals ?? []) {
    if (meal.recipeId && !firstUse.has(meal.recipeId)) firstUse.set(meal.recipeId, n);
    n++;
  }
  return [...recipes].sort((a, b) => (firstUse.get(str(a.id)) ?? 9999) - (firstUse.get(str(b.id)) ?? 9999));
}

export async function buildPlanPdf(data: PlanPdfInput, deps: PlanPdfDeps): Promise<jsPDF> {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const fonts = await deps.registerFonts(doc);
  const logo = await deps.loadLogo().catch(() => null);
  const ctx: Ctx = { doc, fonts, logo };

  const days = data.days ?? [];
  const recipes = orderRecipes(data.recipes ?? [], days);
  const shoppingItems = data.shoppingList?.items ?? [];

  const [cover, images] = await Promise.all([
    deps.loadCover((PAGE_W - COVER_SPLIT) / PAGE_H).catch(() => null),
    Promise.all(recipes.map((r) => (r.imageUrl ? deps.loadImage(r.imageUrl, IMG_ASPECT).catch(() => null) : Promise.resolve(null)))),
  ]);

  // Pre-cálculo de páginas para las etiquetas "Receta · pág. N".
  const blocks = recipes.map((recipe, i) => {
    const image = images[i];
    return measureRecipe(ctx, {
      recipe,
      number: i + 1,
      image,
      imageLeft: true,
      ingredients: parseIngredients(recipe.ingredients),
      steps: parseSteps(recipe.instructions),
    });
  });
  const recipeLayout = layoutRecipes(blocks);
  // Como en el diseño: la receta de arriba lleva la foto a la izquierda; la de abajo, a la derecha.
  recipeLayout.placed.forEach((p) => {
    if (p.block.image) p.block.imageLeft = p.top === RECIPE_TOP;
  });
  const shoppingPages = shoppingItems.length ? layoutShopping(shoppingCards(shoppingItems), SHOPPING_TOP).pages : 0;
  const firstRecipePage = 3 + days.length + shoppingPages + 1;
  const recipePageById = new Map<string, number>();
  recipeLayout.placed.forEach((p) => {
    if (p.block.recipe.id) recipePageById.set(String(p.block.recipe.id), firstRecipePage + p.page);
  });

  const mealLabels = columnsFor(days);

  await drawCover(ctx, data, cover);

  drawOverview(ctx, data, mealLabels, recipes.length > 0);
  if (days.length) drawWeekSummary(ctx, days);
  days.forEach((day, i) =>
    drawDay(ctx, day, i, days.length, (meal) => (meal.recipeId ? recipePageById.get(meal.recipeId) ?? null : null)),
  );
  if (shoppingItems.length) drawShoppingList(ctx, shoppingItems);

  let y = Infinity;
  if (recipeLayout.placed.length) {
    let page = -1;
    for (const p of recipeLayout.placed) {
      if (p.page !== page) {
        addPage(ctx);
        page = p.page;
      }
      if (p.top > RECIPE_TOP) {
        doc.setDrawColor(...C.footerLine);
        doc.setLineWidth(0.3);
        doc.line(M, p.top - RECIPE_GAP / 2 - 1, RIGHT, p.top - RECIPE_GAP / 2 - 1);
      }
      drawRecipe(ctx, p.block, p.top);
    }
    y = recipeLayout.end + 12;
  }

  if ((data.supplements?.length ?? 0) > 0 || str(data.tips)) {
    y = drawSupplementsAndTips(ctx, data) + 6;
  }

  if (y + CLOSING_H > BOTTOM) {
    addPage(ctx);
    y = 20;
  }
  drawClosing(ctx, y);
  drawFooters(ctx);
  return doc;
}

// ── Navegador ─────────────────────────────────────────────────────

function cloudinarySized(url: string): string {
  return url.includes("res.cloudinary.com") && url.includes("/upload/")
    ? url.replace("/upload/", "/upload/c_limit,w_1000,q_auto:good,f_jpg/")
    : url;
}

async function loadCroppedJpeg(src: string, aspect: number, maxW = 1000): Promise<string | null> {
  const res = await fetch(src);
  if (!res.ok) return null;
  const blob = await res.blob();
  const bitmap = await createImageBitmap(blob);
  const srcAspect = bitmap.width / bitmap.height;
  let sw = bitmap.width;
  let sh = bitmap.height;
  if (srcAspect > aspect) sw = Math.round(sh * aspect);
  else sh = Math.round(sw / aspect);
  const sx = Math.round((bitmap.width - sw) / 2);
  const sy = Math.round((bitmap.height - sh) / 2);
  const outW = Math.min(maxW, sw);
  const outH = Math.round(outW / aspect);
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const c2d = canvas.getContext("2d");
  if (!c2d) return null;
  c2d.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outW, outH);
  return canvas.toDataURL("image/jpeg", 0.85);
}

export async function generatePlanPdf(data: PlanPdfInput) {
  const [{ registerPlanPdfFonts }, { loadLogoDataUrl, LOGO_WHITE_SRC }] = await Promise.all([
    import("@/lib/pdf-fonts"),
    import("@/lib/pdf-branding"),
  ]);
  const doc = await buildPlanPdf(data, {
    registerFonts: registerPlanPdfFonts,
    loadLogo: () => loadLogoDataUrl(LOGO_WHITE_SRC),
    loadCover: (aspect) => loadCroppedJpeg("/images/plan-cover.jpg", aspect, 600),
    loadImage: (url, aspect) => loadCroppedJpeg(cloudinarySized(url), aspect, 900),
  });
  const filename = `Plan-${str(data.patientName).replace(/\s+/g, "-") || "alimentario"}.pdf`;
  doc.save(filename);
}
