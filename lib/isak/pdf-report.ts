import { jsPDF } from "jspdf";
import autoTable, { type CellHookData, type RowInput, type UserOptions } from "jspdf-autotable";
import type { IsakResult } from "@/lib/isak/calculations";
import type { PdfFonts } from "@/lib/pdf-fonts";
import { PROFESSIONAL_BYLINE, PROFESSIONAL_LICENSE, PROFESSIONAL_NAME, PROFESSIONAL_TITLE } from "@/lib/branding";

/**
 * Generador del informe antropométrico ISAK (diseño aprobado en Canva).
 * No depende del navegador: fuentes, logo y rasterizado de SVG se inyectan.
 */
export interface IsakReportInput {
  result: IsakResult;
  paciente: string;
  fecha: string;
  evaluador: string;
  currentDate?: string;
  compareWithDate?: string;
  evolutionData?: { date: string; result: IsakResult }[];
}

export interface IsakReportDeps {
  registerFonts: (doc: jsPDF) => Promise<PdfFonts>;
  loadLogo: () => Promise<string | null>;
  /** SVG → PNG data URL. */
  rasterize: (svg: string, width: number, height: number, scale: number) => Promise<string>;
}

type RGB = [number, number, number];
type PdfDocument = jsPDF & { lastAutoTable?: { finalY: number } };

// Paleta del informe (tomada del diseño aprobado en Canva).
const C = {
  green: [19, 128, 91] as RGB,
  greenDark: [14, 79, 58] as RGB,
  greenLight: [79, 160, 128] as RGB,
  card: [242, 246, 243] as RGB,
  text: [28, 43, 37] as RGB,
  muted: [93, 108, 101] as RGB,
  line: [218, 226, 221] as RGB,
  grid: [208, 216, 211] as RGB,
  amber: [200, 140, 25] as RGB,
  fat: [227, 176, 59] as RGB,
  muscle: [178, 58, 48] as RGB,
  bone: [125, 138, 130] as RGB,
  other: [199, 212, 203] as RGB,
  prev: [176, 186, 181] as RGB,
  white: [255, 255, 255] as RGB,
};

const ADIP_TONES = ["#F7E6B5", "#E9CB8A", "#D9AE5E", "#C99238", "#B5730F"];
const MUSC_TONES = ["#F4D0CA", "#E2A39B", "#CF7970", "#B9493F", "#9C221B"];
const NEUTRAL_FILL = "#DCE3DF";

const PAGE_W = 210;
const MARGIN = 12.7;
const CONTENT_W = PAGE_W - MARGIN * 2;
const COL_GAP = 3.9;
const COL_W = (CONTENT_W - COL_GAP) / 2;
const COL2_X = MARGIN + COL_W + COL_GAP;
const EYEBROW = "INFORME ANTROPOMÉTRICO ISAK";

interface Ctx {
  doc: PdfDocument;
  fonts: PdfFonts;
  logo: string | null;
  decorated: Set<number>;
  raster: IsakReportDeps["rasterize"];
}

// ── Formato numérico (coma decimal, punto de miles) ─────────────
function fmt(v: number | null | undefined, maxDec = 2, minDec = 0): string {
  if (v == null || !Number.isFinite(v)) return "—";
  let s = v.toFixed(maxDec);
  if (minDec < maxDec && s.includes(".")) {
    const [int, dec] = s.split(".");
    let d = dec;
    while (d.length > minDec && d.endsWith("0")) d = d.slice(0, -1);
    s = d.length ? `${int}.${d}` : int;
  }
  const [intPart, decPart] = s.split(".");
  const neg = intPart.startsWith("-");
  const digits = neg ? intPart.slice(1) : intPart;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-" : ""}${grouped}${decPart ? `,${decPart}` : ""}`;
}

function withUnit(v: number | null | undefined, unit: string, maxDec = 2, minDec = 0): string {
  const s = fmt(v, maxDec, minDec);
  return s === "—" ? s : `${s} ${unit}`;
}

function diff(cur: number | null | undefined, prev: number | null | undefined, unit = "", maxDec = 2): string {
  if (cur == null || prev == null || !Number.isFinite(cur) || !Number.isFinite(prev)) return "—";
  const d = Math.round((cur - prev) * 100) / 100;
  const s = `${d > 0 ? "+" : ""}${fmt(d, maxDec)}`;
  return unit ? `${s} ${unit}` : s;
}

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function status(value?: string) {
  if (!value || value === "-") return "Sin dato";
  if (/obesidad|elevado|alto|sobrepeso|encima|bajo peso|muy bajo/i.test(value)) return "Para observar";
  if (/normopeso|óptimo|saludable|bajo|bueno|aceptable|muy bueno|medio/i.test(value)) return "Dentro de referencia";
  return "Interpretar en consulta";
}

function statusColor(value?: string): RGB {
  return status(value) === "Para observar" ? C.amber : C.green;
}

// ── Primitivas de diseño ────────────────────────────────────────
function font(ctx: Ctx, kind: "regular" | "bold" | "heading", size: number, color: RGB = C.text) {
  const family = kind === "heading" ? ctx.fonts.heading : ctx.fonts.body;
  ctx.doc.setFont(family, kind === "regular" ? "normal" : "bold");
  ctx.doc.setFontSize(size);
  ctx.doc.setTextColor(...color);
}

function spaced(ctx: Ctx, text: string, x: number, y: number, space: number) {
  ctx.doc.setCharSpace(space);
  ctx.doc.text(text, x, y);
  ctx.doc.setCharSpace(0);
}

function drawTopBar(ctx: Ctx) {
  const { doc } = ctx;
  doc.setFillColor(...C.green);
  doc.rect(0, 0, PAGE_W, 4, "F");
  if (ctx.logo) {
    try {
      doc.addImage(ctx.logo, "PNG", PAGE_W - MARGIN - 25, 7.6, 25, (25 * 363) / 688);
    } catch {
      void 0;
    }
  }
  ctx.decorated.add(doc.getCurrentPageInfo().pageNumber);
}

function startPage(ctx: Ctx, title: string, eyebrow = EYEBROW, first = false) {
  if (!first) ctx.doc.addPage();
  drawTopBar(ctx);
  font(ctx, "bold", 7.8, C.green);
  spaced(ctx, eyebrow, MARGIN, 12.3, 0.35);
  font(ctx, "heading", 19.5, C.text);
  ctx.doc.text(title, MARGIN, 21);
}

function sectionTitle(ctx: Ctx, text: string, y: number) {
  font(ctx, "heading", 9.4, C.green);
  spaced(ctx, text.toUpperCase(), MARGIN, y, 0.45);
  ctx.doc.setDrawColor(...C.green);
  ctx.doc.setLineWidth(0.4);
  ctx.doc.line(MARGIN, y + 4.4, MARGIN + CONTENT_W, y + 4.4);
  ctx.doc.setLineWidth(0.2);
}

function card(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.doc.setFillColor(...C.card);
  ctx.doc.roundedRect(x, y, w, h, 2.4, 2.4, "F");
}

function dot(ctx: Ctx, x: number, y: number, color: RGB, r = 1.3) {
  ctx.doc.setFillColor(...color);
  ctx.doc.circle(x, y, r, "F");
}

function diamond(ctx: Ctx, cx: number, cy: number, color: RGB, s = 1.4) {
  ctx.doc.setFillColor(...color);
  ctx.doc.lines([[s, s], [-s, s], [-s, -s], [s, -s]], cx, cy - s, [1, 1], "F", true);
}

/** Barra con esquinas superiores redondeadas. */
function bar(ctx: Ctx, x: number, top: number, w: number, h: number, color: RGB) {
  if (h <= 0.05) return;
  const { doc } = ctx;
  const r = Math.min(1.1, w / 4, h);
  doc.setFillColor(...color);
  doc.roundedRect(x, top, w, h, r, r, "F");
  if (h > r) doc.rect(x, top + r, w, h - r, "F");
}

function niceScale(max: number, target = 6) {
  const safeMax = max > 0 ? max : 1;
  const raw = safeMax / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  return { step, top: Math.ceil(safeMax / step) * step };
}

interface BarSeries {
  color: RGB;
  values: (number | null)[];
}

function drawBarChart(
  ctx: Ctx,
  area: { x: number; top: number; right: number; bottom: number },
  categories: string[],
  series: BarSeries[],
  opts: { rotate?: boolean; groupFill?: number } = {}
) {
  const { doc } = ctx;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null && Number.isFinite(v));
  const { step, top } = niceScale(Math.max(...all, 1));
  const plotX = area.x + 7;
  const plotW = area.right - plotX;
  const plotH = area.bottom - area.top;
  const yOf = (v: number) => area.bottom - (v / top) * plotH;

  font(ctx, "regular", 8, C.text);
  doc.setDrawColor(...C.grid);
  doc.setLineWidth(0.2);
  for (let t = 0; t <= top + 1e-9; t += step) {
    const ty = yOf(t);
    doc.line(plotX, ty, area.right, ty);
    doc.text(fmt(t, 1), plotX - 2, ty + 1.1, { align: "right" });
  }

  const slot = plotW / Math.max(1, categories.length);
  const groupW = slot * (opts.groupFill ?? 0.9);
  const innerGap = series.length > 1 ? 0.6 : 0;
  const bw = (groupW - innerGap * (series.length - 1)) / series.length;

  categories.forEach((label, ci) => {
    const gx = plotX + ci * slot + (slot - groupW) / 2;
    series.forEach((s, si) => {
      const v = s.values[ci];
      if (v == null || !Number.isFinite(v)) return;
      const bx = gx + si * (bw + innerGap);
      bar(ctx, bx, yOf(v), bw, area.bottom - yOf(v), s.color);
    });
    const cx = plotX + ci * slot + slot / 2;
    font(ctx, "regular", 8, C.text);
    if (opts.rotate) {
      const tw = doc.getTextWidth(label);
      const k = Math.SQRT1_2;
      doc.text(label, cx - tw * k + 1, area.bottom + 2.5 + tw * k, { angle: 45 });
    } else {
      doc.text(label, cx, area.bottom + 4, { align: "center" });
    }
  });
}

function legend(ctx: Ctx, items: { label: string; color: RGB }[], x: number, y: number, gap = 5) {
  let lx = x;
  font(ctx, "regular", 8.6, C.text);
  items.forEach((it) => {
    dot(ctx, lx + 1.3, y - 1.1, it.color, 1.35);
    ctx.doc.text(it.label, lx + 3.8, y);
    lx += 3.8 + ctx.doc.getTextWidth(it.label) + gap;
  });
}

function tableOptions(ctx: Ctx, fontSize: number): Partial<UserOptions> {
  return {
    theme: "plain",
    margin: { top: 30, bottom: 20, left: MARGIN, right: MARGIN },
    styles: {
      font: ctx.fonts.body,
      fontSize,
      textColor: C.text,
      cellPadding: { top: 3.2, bottom: 3.2, left: 3, right: 3 },
      lineColor: C.line,
      lineWidth: { bottom: 0.2 },
      valign: "middle",
    },
    headStyles: {
      fillColor: C.greenDark,
      textColor: C.white,
      fontStyle: "bold",
      cellPadding: { top: 4.2, bottom: 4.2, left: 3, right: 3 },
      lineWidth: 0,
    },
    alternateRowStyles: { fillColor: C.card },
    didDrawPage: () => {
      if (!ctx.decorated.has(ctx.doc.getCurrentPageInfo().pageNumber)) drawTopBar(ctx);
    },
  };
}

function drawFooters(ctx: Ctx, paciente: string, fecha: string) {
  const { doc } = ctx;
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setDrawColor(...C.line);
    doc.setLineWidth(0.4);
    doc.line(MARGIN, 282.5, PAGE_W - MARGIN, 282.5);
    font(ctx, "regular", 7.6, C.muted);
    doc.text(PROFESSIONAL_BYLINE, MARGIN, 287.6);
    doc.text(`${paciente} · ${fecha} · Página ${i} de ${total}`, PAGE_W - MARGIN, 287.6, { align: "right" });
  }
}

// ── Siluetas por zona ───────────────────────────────────────────
type Segment = "chest" | "abdomen" | "pelvis" | "arms" | "thighs" | "legs";

function bodySvg(fills: Partial<Record<Segment, string>>): string {
  const f = (s: Segment) => fills[s] ?? NEUTRAL_FILL;
  const stroke = `stroke="#ffffff" stroke-width="1.3" stroke-linejoin="round"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 200" width="100" height="200">
  <ellipse cx="50" cy="13" rx="8.5" ry="10.5" fill="${NEUTRAL_FILL}" ${stroke}/>
  <rect x="45" y="22" width="10" height="8" rx="2" fill="${NEUTRAL_FILL}" ${stroke}/>
  <rect x="17.5" y="31" width="10" height="46" rx="5" fill="${f("arms")}" ${stroke}/>
  <rect x="72.5" y="31" width="10" height="46" rx="5" fill="${f("arms")}" ${stroke}/>
  <path d="M28 32 Q50 27 72 32 L69 62 L31 62 Z" fill="${f("chest")}" ${stroke}/>
  <path d="M31 62 L69 62 L67.5 84 L32.5 84 Z" fill="${f("abdomen")}" ${stroke}/>
  <path d="M32.5 84 L67.5 84 Q70 97 65 103 L35 103 Q30 97 32.5 84 Z" fill="${f("pelvis")}" ${stroke}/>
  <rect x="35" y="102" width="14" height="47" rx="5" fill="${f("thighs")}" ${stroke}/>
  <rect x="51" y="102" width="14" height="47" rx="5" fill="${f("thighs")}" ${stroke}/>
  <rect x="36" y="149" width="12" height="46" rx="4.5" fill="${f("legs")}" ${stroke}/>
  <rect x="52" y="149" width="12" height="46" rx="4.5" fill="${f("legs")}" ${stroke}/>
</svg>`;
}

function toneIndex(v: number | null, values: (number | null)[]): number {
  const nums = values.filter((n): n is number => n != null && Number.isFinite(n));
  if (v == null || nums.length === 0) return -1;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  if (max - min < 1e-9) return 2;
  return 1 + Math.round(((v - min) / (max - min)) * 3);
}

function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

async function drawDistribution(ctx: Ctx, result: IsakResult, y: number) {
  const { doc } = ctx;
  const h = 81.6;
  card(ctx, MARGIN, y, CONTENT_W, h);

  const adip = result.zonas.adiposo;
  const musc = result.zonas.muscular;
  const adipVals = [adip.superiorPct, adip.centralPct, adip.inferiorPct];
  const muscVals = [musc.brazoPct, musc.musloPct, musc.piernaPct];
  const tone = (tones: string[], v: number | null, vals: (number | null)[]) => {
    const i = toneIndex(v, vals);
    return i < 0 ? undefined : tones[i];
  };

  const adipFills = {
    chest: tone(ADIP_TONES, adip.superiorPct, adipVals),
    arms: tone(ADIP_TONES, adip.superiorPct, adipVals),
    abdomen: tone(ADIP_TONES, adip.centralPct, adipVals),
    pelvis: tone(ADIP_TONES, adip.inferiorPct, adipVals),
    thighs: tone(ADIP_TONES, adip.inferiorPct, adipVals),
    legs: tone(ADIP_TONES, adip.inferiorPct, adipVals),
  };
  const muscFills = {
    arms: tone(MUSC_TONES, musc.brazoPct, muscVals),
    thighs: tone(MUSC_TONES, musc.musloPct, muscVals),
    legs: tone(MUSC_TONES, musc.piernaPct, muscVals),
  };

  // Títulos
  font(ctx, "heading", 9.8, [196, 128, 18]);
  doc.text("Tejido adiposo por zona", MARGIN + 7.5, y + 8.2);
  font(ctx, "regular", 7.4, C.muted);
  doc.text("% del tejido adiposo total", MARGIN + 7.5, y + 12.2);
  font(ctx, "heading", 9.8, [180, 48, 38]);
  doc.text("Tejido muscular por segmento", MARGIN + CONTENT_W - 7.5, y + 8.2, { align: "right" });
  font(ctx, "regular", 7.4, C.muted);
  doc.text("% del músculo total", MARGIN + CONTENT_W - 7.5, y + 12.2, { align: "right" });

  // Figuras (100×200 → 27,5×55 mm)
  const figTop = y + 16.2;
  const scale = 0.275;
  const leftFigX = 59.25;
  const rightFigX = 123.25;
  try {
    const [a, m] = await Promise.all([
      ctx.raster(bodySvg(adipFills), 100, 200, 6),
      ctx.raster(bodySvg(muscFills), 100, 200, 6),
    ]);
    doc.addImage(a, "PNG", leftFigX, figTop, 100 * scale, 200 * scale);
    doc.addImage(m, "PNG", rightFigX, figTop, 100 * scale, 200 * scale);
  } catch {
    void 0;
  }
  const fy = (svgY: number) => figTop + svgY * scale;
  const fxL = (svgX: number) => leftFigX + svgX * scale;
  const fxR = (svgX: number) => rightFigX + svgX * scale;

  const zoneBlock = (
    side: "left" | "right",
    label: string,
    value: number | null,
    isMax: boolean,
    color: string | undefined,
    labelY: number,
    lineFrom: number,
    lineTo: number,
    lineY: number
  ) => {
    const rgb = color ? hexToRgb(color) : C.grid;
    const barX = side === "left" ? MARGIN + 7.8 : MARGIN + CONTENT_W - 9;
    doc.setFillColor(...rgb);
    doc.roundedRect(barX, labelY - 3, 1.2, 9.5, 0.6, 0.6, "F");
    const tx = side === "left" ? barX + 3.6 : barX - 2.4;
    const align = side === "left" ? "left" : "right";
    font(ctx, isMax ? "bold" : "regular", 8, C.muted);
    doc.text(isMax ? `${label}  · mayor` : label, tx, labelY, { align });
    font(ctx, "heading", 13.5, C.text);
    doc.text(value == null ? "—" : `${fmt(value, 2, 2)} %`, tx, labelY + 5.6, { align });
    doc.setDrawColor(190, 200, 194);
    doc.setLineWidth(0.25);
    doc.line(lineFrom, lineY, lineTo, lineY);
  };

  const adipMax = adip.predominante;
  zoneBlock("left", "Superior", adip.superiorPct, adipMax === "Superior", adipFills.chest, y + 23.8, 52.3, fxL(17.5), fy(41));
  zoneBlock("left", "Central", adip.centralPct, adipMax === "Central", adipFills.abdomen, y + 37.4, 52.3, fxL(31.8), fy(73));
  zoneBlock("left", "Inferior", adip.inferiorPct, adipMax === "Inferior", adipFills.thighs, y + 52.6, 52.3, fxL(35), fy(128));

  const muscMax = musc.predominante;
  zoneBlock("right", "Brazo", musc.brazoPct, muscMax === "Brazo", muscFills.arms, y + 28.2, 151.5, fxR(82.5), fy(48));
  zoneBlock("right", "Muslo", musc.musloPct, muscMax === "Muslo", muscFills.thighs, y + 50, 151.5, fxR(65), fy(127));
  zoneBlock("right", "Pierna", musc.piernaPct, muscMax === "Pierna", muscFills.legs, y + 63, 151.5, fxR(64), fy(176));

  // Leyendas Menor → Mayor
  const legendY = y + 77;
  const scaleLegend = (x: number, tones: string[]) => {
    font(ctx, "regular", 7.4, C.muted);
    doc.text("Menor", x, legendY);
    tones.forEach((t, i) => {
      doc.setFillColor(...hexToRgb(t));
      doc.roundedRect(x + 11.2 + i * 5.3, legendY - 2.2, 4.9, 2, 0.6, 0.6, "F");
    });
    doc.text("Mayor %", x + 11.2 + 5 * 5.3 + 1.3, legendY);
  };
  scaleLegend(MARGIN + 7.5, ADIP_TONES);
  scaleLegend(112.5, MUSC_TONES);
}

// ── Página 1: resumen ───────────────────────────────────────────
async function pageSummary(
  ctx: Ctx,
  result: IsakResult,
  prev: IsakResult | null,
  prevLabel: string | null,
  paciente: string,
  fecha: string,
  evaluador: string
) {
  const { doc } = ctx;
  startPage(
    ctx,
    "Informe antropométrico ISAK",
    `${PROFESSIONAL_NAME.toUpperCase()} · ${PROFESSIONAL_TITLE.toUpperCase()} · ${PROFESSIONAL_LICENSE}`,
    true
  );

  // Datos del informe
  card(ctx, MARGIN, 26.4, CONTENT_W, 13.2);
  const info: [string, string][] = [
    ["PACIENTE", paciente],
    ["FECHA DE EVALUACIÓN", fecha],
    ["EVALUADOR", evaluador],
  ];
  [MARGIN + 4.8, 78.6, 140.2].forEach((x, i) => {
    font(ctx, "bold", 7, C.muted);
    spaced(ctx, info[i][0], x, 31.4, 0.3);
    font(ctx, "bold", 10.2, C.text);
    doc.text(info[i][1] || "—", x, 36.8);
  });

  // Resumen
  sectionTitle(ctx, "Resumen de la evaluación", 48.2);
  const fr = result.fraccionamiento;
  const imcColor = statusColor(result.datos.imcClasificacion);
  const cards: { label: string; value: string; note: string; noteColor?: RGB }[] = [
    { label: "Peso", value: withUnit(result.datos.peso, "kg", 1, 1), note: result.datos.imcClasificacion, noteColor: imcColor },
    { label: "IMC", value: withUnit(result.datos.imc, "kg/m²", 1, 1), note: result.datos.imcClasificacion, noteColor: imcColor },
    { label: "Masa adiposa", value: withUnit(fr.masaAdiposaPct, "%", 1, 1), note: `${withUnit(fr.masaAdiposaKg, "kg", 1, 1)} (estimado)` },
    { label: "Masa muscular", value: withUnit(fr.masaMuscularPct, "%", 1, 1), note: `${withUnit(fr.masaMuscularKg, "kg", 1, 1)} (estimado)` },
  ];
  const cardW = (CONTENT_W - 3 * 4.5) / 4;
  cards.forEach((c, i) => {
    const x = MARGIN + i * (cardW + 4.5);
    card(ctx, x, 57.7, cardW, 25.3);
    font(ctx, "regular", 8.6, C.muted);
    doc.text(c.label, x + 4.2, 64.4);
    font(ctx, "heading", 16, C.text);
    doc.text(c.value, x + 4.2, 72.6);
    if (c.noteColor) font(ctx, "bold", 7.8, c.noteColor);
    else font(ctx, "regular", 7.8, C.muted);
    doc.text(c.note, x + 4.2, 78.8);
  });

  // Composición corporal (kg)
  sectionTitle(ctx, "Composición corporal (kg)", 94.3);
  const fatKg = (r: IsakResult) => r.bicompartimental.masaGrasaKg ?? r.fraccionamiento.masaAdiposaKg ?? null;
  const leanKg = (r: IsakResult) =>
    r.bicompartimental.masaLibreGrasaKg ?? Math.max(0, r.datos.peso - (r.fraccionamiento.masaAdiposaKg ?? 0));
  const groups = prev && prevLabel ? [prevLabel, "Actual"] : ["Actual"];
  const pick = (get: (r: IsakResult) => number | null) => (prev && prevLabel ? [get(prev), get(result)] : [get(result)]);

  const chartCard = (
    x: number,
    title: string,
    items: { label: string; color: RGB; get: (r: IsakResult) => number | null }[]
  ) => {
    const y = 103.9;
    const h = 65.9;
    card(ctx, x, y, COL_W, h);
    font(ctx, "bold", 9, C.text);
    doc.text(title, x + 4.8, y + 6.4);
    legend(
      ctx,
      items.map((it) => ({ label: `${it.label} · ${withUnit(it.get(result), "kg", 1, 1)}`, color: it.color })),
      x + 4.8,
      y + 15
    );
    drawBarChart(
      ctx,
      { x: x + 2.5, top: y + 20.5, right: x + COL_W - 3.2, bottom: y + h - 6.5 },
      groups,
      items.map((it) => ({ color: it.color, values: pick(it.get) })),
      { groupFill: 0.98 }
    );
  };

  chartCard(MARGIN, "Masa grasa y masa libre de grasa", [
    { label: "Masa grasa", color: C.fat, get: fatKg },
    { label: "Libre de grasa", color: C.green, get: leanKg },
  ]);
  chartCard(COL2_X, "Tejido adiposo y tejido muscular", [
    { label: "Adiposo", color: C.fat, get: (r) => r.fraccionamiento.masaAdiposaKg },
    { label: "Muscular", color: C.muscle, get: (r) => r.fraccionamiento.masaMuscularKg },
  ]);

  // Distribución adiposo muscular
  sectionTitle(ctx, "Distribución adiposo muscular", 182.5);
  await drawDistribution(ctx, result, 192.3);
}

// ── Página 2: índices y referencias ─────────────────────────────
interface ScaleSegment {
  range: string;
  name: string;
}

function indexCard(
  ctx: Ctx,
  y: number,
  cfg: {
    title: string;
    value: number | null;
    clasificacion: string;
    prev: number | null;
    description: string;
    segments: ScaleSegment[];
    active: number;
  }
) {
  const { doc } = ctx;
  const h = 43;
  card(ctx, MARGIN, y, CONTENT_W, h);
  const color = statusColor(cfg.clasificacion);
  const x = MARGIN + 5.2;

  font(ctx, "heading", 10.5, C.text);
  doc.text(cfg.title, x, y + 6.9);
  font(ctx, "heading", 24, C.text);
  doc.text(fmt(cfg.value, 2, 2), x, y + 18.8);
  font(ctx, "bold", 8.6, color);
  doc.text(`Clasificación: ${cfg.clasificacion}`, x, y + 25.6);
  font(ctx, "regular", 8.2, C.muted);
  doc.text(
    `Anterior ${cfg.prev != null ? fmt(cfg.prev, 2, 2) : "—"}   ·   Diferencia ${diff(cfg.value, cfg.prev)}`,
    x,
    y + 31.4
  );

  const sx = 78.9;
  const sw = MARGIN + CONTENT_W - 5.2 - sx;
  font(ctx, "regular", 8.6, C.muted);
  doc.text(doc.splitTextToSize(cfg.description, sw), sx, y + 6.4, { lineHeightFactor: 1.4 });

  const gap = 0.7;
  const segW = (sw - gap * (cfg.segments.length - 1)) / cfg.segments.length;
  const barY = y + 23;
  cfg.segments.forEach((s, i) => {
    const segX = sx + i * (segW + gap);
    const active = i === cfg.active;
    doc.setFillColor(...(active ? color : ([214, 224, 218] as RGB)));
    doc.roundedRect(segX, barY, segW, 2.7, 0.8, 0.8, "F");
    if (active) diamond(ctx, segX + segW / 2, barY - 2.3, color);
    font(ctx, active ? "bold" : "regular", 7.8, active ? C.text : C.muted);
    doc.text(s.range, segX + segW / 2, barY + 6.2, { align: "center" });
    doc.text(s.name, segX + segW / 2, barY + 9.6, { align: "center" });
  });
}

function healthRows(result: IsakResult): RowInput[] {
  const female = /fem/i.test(result.datos.genero);
  const conicidadRef =
    female && result.datos.edad != null && result.datos.edad > 49
      ? "H: <1,25 · M: <1,22 (>49 a)"
      : "H: <1,25 · M: <1,18 (≤49 a)";
  const rows: RowInput[] = result.salud.map((item) => {
    const nombre =
      item.nombre === "Perímetro cintura"
        ? "Perímetro de cintura"
        : item.nombre === "Índice cintura cadera"
          ? "Índice cintura/cadera"
          : item.nombre;
    let ref = item.rangoSaludable.replace(/(\d)\.(\d)/g, "$1,$2").replace(" - ", " – ");
    if (item.nombre === "Índice de conicidad") ref = conicidadRef;
    if (item.unidad === "mm" && /^[<≤>]\s*[\d,]+$/.test(ref)) ref = `${ref} mm`;
    const lectura = item.interpretacion
      .replace(/^Óptimo.*/, "Óptimo")
      .replace(/^Riesgo cardiometabólico (bajo|elevado) \(/, "Riesgo $1 (");
    const valor = item.unidad ? withUnit(item.valor, item.unidad) : fmt(item.valor, 2);
    return [nombre, valor, ref, status(item.interpretacion), lectura];
  });
  const iam = result.indiceAdiposoMuscular;
  const imo = result.indiceMusculoOseo;
  rows.push(["Índice adiposo-muscular", fmt(iam.valor, 2, 2), "Ver escala (< 0,35 muy bueno)", status(iam.clasificacion), iam.clasificacion]);
  rows.push(["Índice músculo/óseo", fmt(imo.valor, 2, 2), "Ver escala (2,11–2,78 medio)", status(imo.clasificacion), imo.clasificacion]);
  return rows;
}

function pageIndices(ctx: Ctx, result: IsakResult, prev: IsakResult | null) {
  startPage(ctx, "Índices y referencias clínicas");
  sectionTitle(ctx, "Índices de composición corporal", 29.1);

  const iam = result.indiceAdiposoMuscular;
  const iamActive = iam.valor == null ? -1 : iam.valor < 0.35 ? 0 : iam.valor <= 0.45 ? 1 : iam.valor <= 0.55 ? 2 : 3;
  indexCard(ctx, 36.8, {
    title: "Índice adiposo muscular",
    value: iam.valor,
    clasificacion: iam.clasificacion,
    prev: prev?.indiceAdiposoMuscular.valor ?? null,
    description:
      "Expresa cuántos kg de masa adiposa tiene que transportar cada kg de masa muscular. Cuanto menor sea este valor, más eficiente será el desplazamiento.",
    segments: [
      { range: "< 0,35", name: "Muy bueno" },
      { range: "0,35–0,45", name: "Bueno" },
      { range: "0,46–0,55", name: "Aceptable" },
      { range: "> 0,55", name: "Alto" },
    ],
    active: iamActive,
  });

  const imo = result.indiceMusculoOseo;
  const imoActive =
    imo.valor == null ? -1 : imo.valor < 2.01 ? 0 : imo.valor < 2.11 ? 1 : imo.valor <= 2.78 ? 2 : imo.valor <= 2.96 ? 3 : 4;
  indexCard(ctx, 84.3, {
    title: "Índice músculo/óseo",
    value: imo.valor,
    clasificacion: imo.clasificacion,
    prev: prev?.indiceMusculoOseo.valor ?? null,
    description: "Expresa los kg de tejido muscular en función de la estructura ósea.",
    segments: [
      { range: "< 2,01", name: "Muy bajo" },
      { range: "2,01–2,11", name: "Bajo" },
      { range: "2,11–2,78", name: "Medio" },
      { range: "2,78–2,96", name: "Alto" },
      { range: "> 2,96", name: "Muy alto" },
    ],
    active: imoActive,
  });

  sectionTitle(ctx, "Indicadores de salud y referencias", 136.2);
  autoTable(ctx.doc, {
    ...tableOptions(ctx, 8.2),
    startY: 144.6,
    head: [["Indicador", "Valor", "Referencia", "Estado", "Lectura"]],
    body: healthRows(result),
    columnStyles: {
      0: { cellWidth: 35, fontStyle: "bold" },
      1: { cellWidth: 21, fontStyle: "bold" },
      2: { cellWidth: 46 },
      3: { cellWidth: 27, fontStyle: "bold" },
    },
    didParseCell: (data: CellHookData) => {
      if (data.section === "body" && data.column.index === 3) {
        data.cell.styles.textColor = data.cell.raw === "Para observar" ? C.amber : C.green;
      }
    },
  });
}

// ── Página 3: mediciones ────────────────────────────────────────
const FOLD_SHORT: Record<string, string> = {
  Tríceps: "Tríceps",
  Subescapular: "Subesc.",
  Supraespinal: "Supraesp.",
  Abdominal: "Abdom.",
  Muslo: "Muslo",
  Pierna: "Pierna",
};
const PERIM_SHORT: Record<string, string> = {
  "Brazo relajado": "Brazo rel.",
  "Brazo flexionado y contraído": "Brazo flex.",
  Cintura: "Cintura",
  Cadera: "Cadera",
  "Muslo medio": "Muslo",
  Pierna: "Pierna",
};

type DetailRow = [string, number | null | undefined, number | null | undefined, string];

function measureTable(ctx: Ctx, title: string, rows: DetailRow[], x: number, y: number): number {
  font(ctx, "heading", 9.4, C.green);
  ctx.doc.text(title, x, y);
  autoTable(ctx.doc, {
    ...tableOptions(ctx, 7.8),
    startY: y + 3.6,
    margin: { top: 30, bottom: 20, left: x, right: PAGE_W - x - COL_W },
    tableWidth: COL_W,
    styles: {
      font: ctx.fonts.body,
      fontSize: 7.8,
      textColor: C.text,
      cellPadding: { top: 2.1, bottom: 2.1, left: 2.6, right: 1.4 },
      lineColor: C.line,
      lineWidth: { bottom: 0.2 },
      valign: "middle",
    },
    headStyles: {
      fillColor: C.greenDark,
      textColor: C.white,
      fontStyle: "bold",
      cellPadding: { top: 2.4, bottom: 2.4, left: 2.6, right: 1.4 },
      lineWidth: 0,
    },
    head: [["Sitio", "Actual", "Ant.", "Dif."]],
    body: rows.map(([sitio, cur, prev, unit]) => [sitio, withUnit(cur, unit), withUnit(prev, unit), diff(cur, prev, unit)]),
    columnStyles: {
      0: { cellWidth: 34 },
      1: { cellWidth: 20, fontStyle: "bold" },
      2: { cellWidth: 17.5, fontSize: 7.2 },
      3: { fontSize: 7.2 },
    },
  });
  return ctx.doc.lastAutoTable?.finalY ?? y + 30;
}

function pageMeasurements(ctx: Ctx, result: IsakResult, prev: IsakResult | null, prevLabel: string | null) {
  const { doc } = ctx;
  startPage(ctx, "Mediciones antropométricas");
  sectionTitle(ctx, "Pliegues cutáneos y perímetros", 29.1);

  const foldPrev = (name: string) => prev?.adiposidad.porPliegue.find((p) => p.nombre === name)?.valor ?? null;
  const perimPrev = (name: string) => prev?.mediciones.perimetros.find((p) => p.nombre === name)?.valor ?? null;

  const measureCard = (
    x: number,
    title: string,
    labels: string[],
    cur: (number | null)[],
    prevVals: (number | null)[],
    color: RGB
  ) => {
    const y = 37;
    const h = 66;
    card(ctx, x, y, COL_W, h);
    font(ctx, "bold", 9, C.text);
    doc.text(title, x + 4.8, y + 6.4);
    if (prev && prevLabel) {
      legend(ctx, [{ label: prevLabel, color: C.prev }, { label: "Actual", color }], x + COL_W - 46, y + 6.4, 4);
    }
    drawBarChart(
      ctx,
      { x: x + 1.5, top: y + 12.5, right: x + COL_W - 2.5, bottom: y + h - 17.5 },
      labels,
      prev ? [{ color: C.prev, values: prevVals }, { color, values: cur }] : [{ color, values: cur }],
      { rotate: true, groupFill: 0.9 }
    );
  };

  const folds = result.adiposidad.porPliegue;
  measureCard(
    MARGIN,
    "Pliegues cutáneos (mm)",
    folds.map((f) => FOLD_SHORT[f.nombre] ?? f.nombre),
    folds.map((f) => f.valor),
    folds.map((f) => foldPrev(f.nombre)),
    C.green
  );
  const perims = result.mediciones.perimetros;
  measureCard(
    COL2_X,
    "Perímetros (cm)",
    perims.map((p) => PERIM_SHORT[p.nombre] ?? p.nombre),
    perims.map((p) => p.valor),
    perims.map((p) => perimPrev(p.nombre)),
    C.greenLight
  );

  sectionTitle(ctx, "Detalle de mediciones", 111);

  // Columna izquierda
  let ly = measureTable(
    ctx,
    "Datos generales",
    [
      ["Peso", result.datos.peso, prev?.datos.peso, "kg"],
      ["Talla", result.datos.talla, prev?.datos.talla, "cm"],
      ["IMC", result.datos.imc, prev?.datos.imc, "kg/m²"],
    ],
    MARGIN,
    124.4
  );
  ly = measureTable(
    ctx,
    "Pliegues cutáneos",
    [
      ...folds.map((f): DetailRow => [f.nombre, f.valor, foldPrev(f.nombre), "mm"]),
      ["Sumatoria de 6", result.sumatorio6Pliegues, prev?.sumatorio6Pliegues, "mm"],
    ],
    MARGIN,
    ly + 10
  );

  // Medidas clave
  const waist = perims.find((p) => p.nombre === "Cintura")?.valor ?? null;
  const icc = result.salud.find((s) => s.nombre === "Índice cintura cadera")?.valor ?? null;
  const ky = ly + 8.5;
  card(ctx, MARGIN, ky, COL_W, 29);
  font(ctx, "heading", 9.4, C.text);
  doc.text("Medidas clave", MARGIN + 4.8, ky + 6.8);
  const key: [string, string][] = [
    [withUnit(result.sumatorio6Pliegues, "mm"), "Sumatoria 6 pliegues"],
    [withUnit(waist, "cm"), "Cintura"],
    [fmt(icc, 2), "Índice cintura/cadera"],
  ];
  key.forEach(([v, l], i) => {
    const kx = MARGIN + 4.8 + i * 28.6;
    font(ctx, "heading", 15, C.text);
    doc.text(v, kx, ky + 16);
    font(ctx, "regular", 7.6, C.muted);
    doc.text(doc.splitTextToSize(l, 24), kx, ky + 21.4, { lineHeightFactor: 1.3 });
  });

  // Columna derecha
  let ry = measureTable(
    ctx,
    "Perímetros",
    perims.map((p): DetailRow => [
      p.nombre === "Brazo flexionado y contraído" ? "Brazo flex. y contraído" : p.nombre,
      p.valor,
      perimPrev(p.nombre),
      "cm",
    ]),
    COL2_X,
    124.4
  );
  ry = measureTable(
    ctx,
    "Perímetros corregidos",
    [
      ["Brazo", result.distribucion.brazoCorregido, prev?.distribucion.brazoCorregido, "cm"],
      ["Muslo", result.distribucion.musloCorregido, prev?.distribucion.musloCorregido, "cm"],
      ["Pierna", result.distribucion.piernaCorregida, prev?.distribucion.piernaCorregida, "cm"],
    ],
    COL2_X,
    ry + 10
  );
  measureTable(
    ctx,
    "Diámetros óseos",
    [
      ["Húmero · codo", result.diametros.humerusBreadth, prev?.diametros.humerusBreadth, "cm"],
      ["Muñeca · radio-cúbito", result.diametros.biStyloidWrist, prev?.diametros.biStyloidWrist, "cm"],
      ["Fémur · rodilla", result.diametros.femurBreadth, prev?.diametros.femurBreadth, "cm"],
    ],
    COL2_X,
    ry + 10
  );
}

// ── Página 4: composición tisular y energía ─────────────────────
function donutSvg(slices: { value: number; color: RGB }[]): string {
  const total = slices.reduce((a, s) => a + s.value, 0) || 1;
  const cx = 100;
  const cy = 100;
  const R = 99;
  const r = 50;
  let angle = 0;
  const paths = slices
    .map((s) => {
      const sweep = (s.value / total) * Math.PI * 2;
      const a0 = angle;
      const a1 = angle + sweep;
      angle = a1;
      const p = (rad: number, a: number) => [cx + rad * Math.sin(a), cy - rad * Math.cos(a)].map((n) => n.toFixed(3)).join(" ");
      const large = sweep > Math.PI ? 1 : 0;
      const d = `M ${p(R, a0)} A ${R} ${R} 0 ${large} 1 ${p(R, a1)} L ${p(r, a1)} A ${r} ${r} 0 ${large} 0 ${p(r, a0)} Z`;
      return `<path d="${d}" fill="rgb(${s.color.join(",")})" stroke="#ffffff" stroke-width="1.2"/>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">${paths}</svg>`;
}

async function pageComposition(ctx: Ctx, result: IsakResult) {
  const { doc } = ctx;
  startPage(ctx, "Composición tisular y energía");
  sectionTitle(ctx, "Fraccionamiento corporal en cinco componentes", 29.1);

  const fr = result.fraccionamiento;
  const bi = result.bicompartimental;
  const ge = result.gastoEnergetico;

  // Donut
  card(ctx, MARGIN, 37, COL_W, 104.8);
  font(ctx, "bold", 9, C.text);
  doc.text("Distribución de la masa corporal (kg)", MARGIN + 4.2, 43.2);
  const slices = [
    { label: "Muscular", pct: fr.masaMuscularPct, color: C.green },
    { label: "Adiposa", pct: fr.masaAdiposaPct, color: C.fat },
    { label: "Ósea", pct: fr.masaOseaPct, color: C.bone },
    { label: "Otros", pct: fr.otrosPct, color: C.other },
  ];
  legend(ctx, slices.map((s) => ({ label: s.label, color: s.color })), MARGIN + 4.8, 55.3, 5.5);

  const cx = 58;
  const cy = 98;
  const R = 31;
  if (slices.every((s) => s.pct != null && s.pct > 0)) {
    try {
      const png = await ctx.raster(
        donutSvg(slices.map((s) => ({ value: s.pct as number, color: s.color }))),
        200,
        200,
        4
      );
      doc.addImage(png, "PNG", cx - R, cy - R, R * 2, R * 2);
    } catch {
      void 0;
    }
    const total = slices.reduce((a, s) => a + (s.pct ?? 0), 0);
    let acc = 0;
    slices.forEach((s) => {
      const mid = ((acc + (s.pct ?? 0) / 2) / total) * Math.PI * 2;
      acc += s.pct ?? 0;
      const lx = cx + (R + 7) * Math.sin(mid);
      const lyy = cy - (R + 7) * Math.cos(mid);
      const sin = Math.sin(mid);
      const align = Math.abs(sin) < 0.35 ? "center" : sin > 0 ? "left" : "right";
      const ox = align === "left" ? -2 : align === "right" ? 2 : 0;
      font(ctx, "regular", 8.2, C.text);
      doc.text(s.label, lx + ox, lyy - 0.6, { align });
      doc.text(`${fmt(s.pct, 1, 1)} %`, lx + ox, lyy + 3.2, { align });
    });
  } else {
    font(ctx, "regular", 8.5, C.muted);
    doc.text("Sin datos suficientes para el fraccionamiento.", cx, cy, { align: "center" });
  }

  // Tarjetas de energía
  const stat = (y: number, label: string, value: string, note: string) => {
    card(ctx, COL2_X, y, COL_W, 33.6);
    font(ctx, "regular", 8.6, C.muted);
    doc.text(label, COL2_X + 4.8, y + 8.2);
    font(ctx, "heading", 21, C.text);
    doc.text(value, COL2_X + 4.8, y + 20);
    font(ctx, "regular", 7.9, C.muted);
    doc.text(doc.splitTextToSize(note, COL_W - 9.6)[0] ?? "", COL2_X + 4.8, y + 28);
  };
  stat(
    37,
    "Masa libre de grasa",
    withUnit(bi.masaLibreGrasaKg, "kg", 1, 1),
    `Modelo bicompartimental: masa grasa ${withUnit(bi.masaGrasaKg, "kg", 1, 1)} (${withUnit(bi.masaGrasaPct, "%", 1, 1)})`
  );
  stat(72.5, "Metabolismo basal", withUnit(ge.metabolismoBasal, "kcal", 0), ge.metodo);
  const activity = ge.nivelActividad ? ge.nivelActividad.replace(/^Entre (\d+) y (\d+)/i, "$1 a $2").toLowerCase() : "";
  stat(
    108.2,
    "Gasto energético total",
    withUnit(ge.gastoTotal, "kcal", 0),
    ge.pal != null ? `PAL ${fmt(ge.pal, 3)}${activity ? ` · actividad ${activity}` : ""}` : "Requiere nivel de actividad"
  );

  // Detalle por componente
  sectionTitle(ctx, "Detalle por componente", 151);
  const kgPct = (kg: number | null, pct: number | null) => `${withUnit(kg, "kg")} (${withUnit(pct, "%", 1, 1)})`;
  autoTable(doc, {
    ...tableOptions(ctx, 8.4),
    startY: 160.6,
    head: [["Componente / indicador", "Resultado actual", "Detalle / referencia"]],
    body: [
      ["Masa adiposa (Kerr)", kgPct(fr.masaAdiposaKg, fr.masaAdiposaPct), `Zona predominante: ${result.zonas.adiposo.predominante?.toLowerCase() ?? "—"}`],
      ["Masa muscular (Lee)", kgPct(fr.masaMuscularKg, fr.masaMuscularPct), `Zona predominante: ${result.zonas.muscular.predominante?.toLowerCase() ?? "—"}`],
      ["Masa ósea (Rocha)", kgPct(fr.masaOseaKg, fr.masaOseaPct), "Basada en diámetros óseos"],
      ["Otros tejidos", kgPct(fr.otrosTejidosKg, fr.otrosPct), "Modelo de 5 componentes (Ross y Kerr)"],
      ["Masa grasa (bicompartimental)", kgPct(bi.masaGrasaKg, bi.masaGrasaPct), `Masa libre de grasa: ${withUnit(bi.masaLibreGrasaKg, "kg")}`],
      ["Metabolismo basal", withUnit(ge.metabolismoBasal, "kcal"), ge.metodo],
      [
        "Gasto energético total",
        `${withUnit(ge.gastoTotal, "kcal")}${ge.pal != null ? ` · PAL ${fmt(ge.pal, 3)}` : ""}`,
        ge.nivelActividad || "—",
      ],
    ],
    columnStyles: { 0: { cellWidth: 59, fontStyle: "bold" }, 1: { cellWidth: 51, fontStyle: "bold" } },
  });
}

// ── Página opcional: evolución entre controles ──────────────────
type TrendSeries = { label: string; color: RGB; get: (r: IsakResult) => number | null };

function trendCard(
  ctx: Ctx,
  title: string,
  points: { date: string; result: IsakResult }[],
  series: TrendSeries[],
  y: number,
  h: number
) {
  const { doc } = ctx;
  card(ctx, MARGIN, y, CONTENT_W, h);
  font(ctx, "bold", 9, C.text);
  doc.text(title, MARGIN + 4.8, y + 6.4);
  // Leyenda a la derecha
  font(ctx, "regular", 8.2, C.text);
  let lx = MARGIN + CONTENT_W - 4.8;
  [...series].reverse().forEach((s) => {
    lx -= doc.getTextWidth(s.label);
    doc.text(s.label, lx, y + 6.4);
    dot(ctx, lx - 2.5, y + 5.3, s.color, 1.2);
    lx -= 8;
  });

  const values = points
    .flatMap((p) => series.map((s) => s.get(p.result)))
    .filter((v): v is number => v != null && Number.isFinite(v));
  if (!values.length) {
    font(ctx, "regular", 8.2, C.muted);
    doc.text("Sin datos suficientes", MARGIN + 4.8, y + 16);
    return;
  }
  const axisX = MARGIN + 16;
  const plotRight = MARGIN + CONTENT_W - 6;
  const plotX = axisX;
  const inset = 10;
  const plotTop = y + 13;
  const plotBottom = y + h - 9;
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const pad = (rawMax - rawMin) * 0.2 || Math.max(1, rawMax * 0.05);
  const min = rawMin - pad;
  const max = rawMax + pad;
  const px = (i: number) =>
    points.length === 1
      ? (plotX + plotRight) / 2
      : plotX + inset + (i / (points.length - 1)) * (plotRight - plotX - inset * 2);
  const py = (v: number) => plotBottom - ((v - min) / (max - min || 1)) * (plotBottom - plotTop);

  doc.setDrawColor(...C.grid);
  doc.setLineWidth(0.2);
  font(ctx, "regular", 7.4, C.muted);
  [min, (min + max) / 2, max].forEach((t) => {
    doc.line(plotX, py(t), plotRight, py(t));
    doc.text(fmt(t, 1), plotX - 2, py(t) + 1, { align: "right" });
  });
  points.forEach((p, i) => doc.text(fmtDate(p.date), px(i), plotBottom + 5, { align: "center" }));

  series.forEach((s) => {
    let last: { x: number; y: number } | null = null;
    points.forEach((p, i) => {
      const v = s.get(p.result);
      if (v == null || !Number.isFinite(v)) {
        last = null;
        return;
      }
      const pt = { x: px(i), y: py(v) };
      doc.setDrawColor(...s.color);
      doc.setLineWidth(0.7);
      if (last) doc.line(last.x, last.y, pt.x, pt.y);
      dot(ctx, pt.x, pt.y, s.color, 1.1);
      font(ctx, "bold", 7.2, C.text);
      doc.text(fmt(v, 1), pt.x, pt.y - 2.2, { align: "center" });
      last = pt;
    });
  });
  doc.setLineWidth(0.2);
}

function pageEvolution(ctx: Ctx, sorted: { date: string; result: IsakResult }[]) {
  startPage(ctx, "Evolución entre controles");
  sectionTitle(ctx, "Controles registrados", 29.1);
  autoTable(ctx.doc, {
    ...tableOptions(ctx, 8.2),
    startY: 37,
    head: [["Fecha", "Peso (kg)", "IMC", "Adiposa (%)", "Muscular (%)", "Σ6 pliegues (mm)", "IAM"]],
    body: sorted.map((item) => [
      fmtDate(item.date),
      fmt(item.result.datos.peso, 1, 1),
      fmt(item.result.datos.imc, 2),
      fmt(item.result.fraccionamiento.masaAdiposaPct, 1, 1),
      fmt(item.result.fraccionamiento.masaMuscularPct, 1, 1),
      fmt(item.result.sumatorio6Pliegues, 1),
      fmt(item.result.indiceAdiposoMuscular.valor, 2, 2),
    ]),
    columnStyles: { 0: { fontStyle: "bold" } },
  });

  let y = (ctx.doc.lastAutoTable?.finalY ?? 80) + 10;
  const trends: { title: string; series: TrendSeries[] }[] = [
    { title: "Peso (kg)", series: [{ label: "Peso", color: C.green, get: (r) => r.datos.peso }] },
    {
      title: "Masa adiposa y muscular (%)",
      series: [
        { label: "Adiposa", color: C.fat, get: (r) => r.fraccionamiento.masaAdiposaPct },
        { label: "Muscular", color: C.muscle, get: (r) => r.fraccionamiento.masaMuscularPct },
      ],
    },
    { title: "Sumatoria de 6 pliegues (mm)", series: [{ label: "Σ6 pliegues", color: C.greenLight, get: (r) => r.sumatorio6Pliegues }] },
  ];
  const h = 52;
  if (y + 9 > 270) {
    startPage(ctx, "Evolución entre controles");
    y = 29.1;
  }
  sectionTitle(ctx, "Tendencias", y);
  y += 8;
  trends.forEach((t) => {
    if (y + h > 278) {
      startPage(ctx, "Evolución entre controles");
      y = 30;
    }
    trendCard(ctx, t.title, sorted, t.series, y, h);
    y += h + 4.5;
  });
}

// ── Página final: metodología y observaciones ───────────────────
function pageMethodology(ctx: Ctx) {
  const { doc } = ctx;
  startPage(ctx, "Metodología y observaciones");
  sectionTitle(ctx, "Metodología", 29.1);
  autoTable(doc, {
    ...tableOptions(ctx, 8.2),
    startY: 37,
    head: [["Tema", "Detalle"]],
    body: [
      ["Unidades", "Pliegues en milímetros; diámetros óseos, perímetros y talla en centímetros; peso y masas en kilogramos."],
      ["Diámetros óseos", "Biepicondíleo de húmero (codo), biestiloideo de muñeca (radio-cúbito) y biepicondíleo de fémur (rodilla). Son medidas estructurales y no se clasifican como buenas o malas."],
      ["Modelo corporal", "Fraccionamiento estimado según el modelo de cinco componentes de Ross y Kerr. La masa muscular utiliza el modelo de Lee et al. y la masa ósea el de Rocha."],
      ["Índices", "Índice adiposo-muscular (masa adiposa / masa muscular) e índice músculo/óseo (masa muscular / masa ósea)."],
      ["Perímetros corregidos", "Perímetro del segmento descontando el pliegue correspondiente; aproxima el componente muscular de brazo, muslo y pierna."],
      ["Interpretación", "Los rangos son orientativos. La valoración debe considerar contexto clínico, objetivos, antecedentes y cambios entre controles."],
      ["Profesional", `Informe generado para acompañar la consulta de ${PROFESSIONAL_BYLINE}.`],
    ],
    columnStyles: { 0: { cellWidth: 35.6, fontStyle: "bold" } },
  });

  let y = (doc.lastAutoTable?.finalY ?? 130) + 14.5;
  sectionTitle(ctx, "Cómo leer este informe", y);
  y += 8.2;
  const note = (x: number, title: string, text: string) => {
    card(ctx, x, y, COL_W, 29.3);
    font(ctx, "heading", 9.4, C.text);
    doc.text(title, x + 5.2, y + 7);
    font(ctx, "regular", 8.2, C.muted);
    doc.text(doc.splitTextToSize(text, COL_W - 10.4), x + 5.2, y + 12.6, { lineHeightFactor: 1.45 });
  };
  note(
    MARGIN,
    "Comparación entre controles",
    "Los valores permiten comparar tu evolución entre controles. Las estimaciones son orientativas y se interpretan en consulta, nunca como diagnóstico aislado."
  );
  note(
    COL2_X,
    "Importante",
    "Un rango de referencia no reemplaza la valoración clínica. Edad, sexo, antecedentes, objetivos y evolución modifican la lectura de cada indicador."
  );

  y += 29.3 + 8.7;
  sectionTitle(ctx, "Observaciones de la evaluación", y);
  y += 8;
  card(ctx, MARGIN, y, CONTENT_W, 50.2);
  font(ctx, "regular", 8.2, C.muted);
  doc.text("Recomendaciones y acuerdos definidos durante la consulta.", MARGIN + 5.2, y + 6.6);
  doc.setDrawColor(200, 214, 205);
  doc.setLineWidth(0.25);
  [17, 25.5, 34, 42.5].forEach((dy) => doc.line(MARGIN + 5.2, y + dy, MARGIN + CONTENT_W - 5.2, y + dy));

  const sy = Math.min(y + 50.2 + 15.4, 272);
  doc.setDrawColor(...C.text);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, sy, MARGIN + 66, sy);
  doc.line(131.1, sy, MARGIN + CONTENT_W, sy);
  font(ctx, "bold", 8.2, C.text);
  doc.text(PROFESSIONAL_BYLINE, MARGIN, sy + 4);
  doc.text("Fecha de próximo control", 131.1, sy + 4);
}

// ── Punto de entrada ────────────────────────────────────────────
export async function buildIsakReportPdf(input: IsakReportInput, deps: IsakReportDeps): Promise<jsPDF> {
  const { result, paciente, fecha, evaluador, currentDate, compareWithDate, evolutionData = [] } = input;
  const sorted = [...(evolutionData ?? [])]
    .filter((item): item is { date: string; result: IsakResult } => Boolean(item?.date && item?.result))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const currentIdx = currentDate ? Math.max(0, sorted.findIndex((d) => d.date === currentDate)) : sorted.length - 1;
  const other = sorted.filter((d) => d.date !== (sorted[currentIdx]?.date ?? ""));
  const previous =
    (compareWithDate ? other.find((d) => d.date === compareWithDate) : undefined) ??
    sorted[currentIdx - 1] ??
    other[other.length - 1] ??
    null;

  const doc = new jsPDF({ unit: "mm", format: "a4" }) as PdfDocument;
  const fonts = await deps.registerFonts(doc);
  let logo: string | null = null;
  try {
    logo = await deps.loadLogo();
  } catch {
    logo = null;
  }
  const ctx: Ctx = { doc, fonts, logo, decorated: new Set(), raster: deps.rasterize };
  const prev = previous?.result ?? null;
  const prevLabel = previous ? fmtDate(previous.date) : null;

  await pageSummary(ctx, result, prev, prevLabel, paciente, fecha, evaluador);
  pageIndices(ctx, result, prev);
  pageMeasurements(ctx, result, prev, prevLabel);
  await pageComposition(ctx, result);
  if (sorted.length >= 2) pageEvolution(ctx, sorted);
  pageMethodology(ctx);

  drawFooters(ctx, paciente, fecha);
  return doc;
}
