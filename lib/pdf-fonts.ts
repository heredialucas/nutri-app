import type { jsPDF } from "jspdf";

/** Fuentes del informe (TTF estáticos en /public/fonts, licencia OFL). */
const FONT_FILES = [
  { file: "Inter-Regular.ttf", family: "Inter", style: "normal" },
  { file: "Inter-Bold.ttf", family: "Inter", style: "bold" },
  { file: "Montserrat-Bold.ttf", family: "Montserrat", style: "bold" },
] as const;

const fontCache = new Map<string, string>();

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function loadFont(file: string): Promise<string> {
  const cached = fontCache.get(file);
  if (cached) return cached;
  const res = await fetch(`/fonts/${file}`);
  if (!res.ok) throw new Error(`No se pudo cargar la fuente ${file}`);
  const base64 = arrayBufferToBase64(await res.arrayBuffer());
  fontCache.set(file, base64);
  return base64;
}

export interface PdfFonts {
  /** Familia para textos (Inter o helvetica como respaldo). */
  body: string;
  /** Familia para títulos (Montserrat o helvetica como respaldo). */
  heading: string;
}

/** Registra Inter y Montserrat en el documento. Si fallan, usa helvetica. */
export async function registerPdfFonts(doc: jsPDF): Promise<PdfFonts> {
  try {
    const data = await Promise.all(FONT_FILES.map((f) => loadFont(f.file)));
    FONT_FILES.forEach((f, i) => {
      doc.addFileToVFS(f.file, data[i]);
      doc.addFont(f.file, f.family, f.style);
    });
    return { body: "Inter", heading: "Montserrat" };
  } catch {
    return { body: "helvetica", heading: "helvetica" };
  }
}
