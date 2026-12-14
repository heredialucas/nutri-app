"use client";

import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { toast } from "sonner";
import type { IsakResult } from "@/lib/isak/calculations";
import { buildIsakReportPdf, type IsakReportInput } from "@/lib/isak/pdf-report";
import { loadLogoDataUrl, LOGO_DARK_SRC, svgToPngDataUrl } from "@/lib/pdf-branding";
import { registerPdfFonts } from "@/lib/pdf-fonts";

export function IsakPdfButton(props: Omit<IsakReportInput, "result"> & { result: IsakResult }) {
  const generatePdf = async () => {
    try {
      const doc = await buildIsakReportPdf(props, {
        registerFonts: registerPdfFonts,
        loadLogo: () => loadLogoDataUrl(LOGO_DARK_SRC),
        rasterize: svgToPngDataUrl,
      });
      doc.save(`Informe-antropometrico-${props.paciente.replace(/\s+/g, "-")}-${props.fecha.replaceAll("/", "-")}.pdf`);
    } catch (error) {
      console.error(error);
      toast.error("No se pudo generar el informe antropométrico");
    }
  };

  return (
    <Button onClick={generatePdf} variant="outline" size="sm">
      <Download className="mr-2 h-4 w-4" />
      Exportar informe antropométrico
    </Button>
  );
}
