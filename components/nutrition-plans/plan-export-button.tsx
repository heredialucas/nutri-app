"use client";

import { useState } from "react";
import { FileDown, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { generatePlanPdf, type PlanPdfInput } from "@/lib/plan-pdf";

export function PlanExportButton({
  data,
  label = "Descargar PDF",
  variant = "outline",
  size = "sm",
  className,
}: {
  data: PlanPdfInput;
  label?: string;
  variant?: "outline" | "default" | "ghost" | "secondary";
  size?: "sm" | "default" | "lg" | "icon";
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const handleExport = async () => {
    setBusy(true);
    try {
      await generatePlanPdf(data);
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar el PDF del plan");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant={variant} size={size} className={className} onClick={handleExport} disabled={busy}>
      {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FileDown className="h-4 w-4 mr-2" />}
      {busy ? "Generando PDF…" : label}
    </Button>
  );
}
