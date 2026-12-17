"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ImageIcon, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { describePlanAssetsResult, preparePlanAssets } from "@/lib/plan-assets-client";

interface PlanAIActionsProps {
    planId: string;
    /** Si ya hay recetas, se ofrece regenerar sus fotos. */
    hasRecipes?: boolean;
    /** Texto de ayuda (p. ej. en el editor: "usa la versión guardada"). */
    hint?: string;
}

/**
 * Prepara el material del PDF del plan: recetas vinculadas a las comidas con
 * foto IA y lista de compras por categorías. Sólo completa lo que falta.
 */
export function PlanAIActions({ planId, hasRecipes = false, hint }: PlanAIActionsProps) {
    const router = useRouter();
    const [running, setRunning] = useState<"all" | "images" | null>(null);
    const [progress, setProgress] = useState("");

    const run = async (mode: "all" | "images") => {
        setRunning(mode);
        setProgress("Revisando el plan…");
        try {
            const result = await preparePlanAssets(planId, {
                regenerateImages: mode === "images",
                onProgress: setProgress,
            });
            if (result.errors.length) {
                toast.warning(`${describePlanAssetsResult(result)} ${result.errors.join(" ")}`);
            } else {
                toast.success(describePlanAssetsResult(result));
            }
            router.refresh();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "No se pudo preparar el material del PDF");
        } finally {
            setRunning(null);
            setProgress("");
        }
    };

    return (
        <Card className="border-dashed">
            <CardContent className="pt-6">
                <div className="text-center space-y-3">
                    <p className="text-sm font-medium text-muted-foreground">
                        Recetas con foto, vinculadas a las comidas, y lista de compras por categorías para el PDF del plan.
                    </p>
                    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
                    <div className="flex flex-wrap items-center justify-center gap-3">
                        <Button variant="outline" onClick={() => run("all")} disabled={running !== null}>
                            {running === "all" ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Sparkles className="mr-2 size-4" />}
                            Preparar PDF completo
                        </Button>
                        {hasRecipes && (
                            <Button variant="ghost" onClick={() => run("images")} disabled={running !== null}>
                                {running === "images" ? <Loader2 className="mr-2 size-4 animate-spin" /> : <ImageIcon className="mr-2 size-4" />}
                                Regenerar fotos
                            </Button>
                        )}
                    </div>
                    {progress && <p className="text-xs text-muted-foreground">{progress}</p>}
                </div>
            </CardContent>
        </Card>
    );
}
