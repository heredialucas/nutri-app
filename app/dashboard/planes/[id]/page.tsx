import { getNutritionPlanById } from "@/app/actions/nutrition-plans";
import { getPatients } from "@/app/actions/patients";
import { PlanPreview } from "@/components/nutrition-plans/plan-preview";
import { PlanAIActions } from "@/components/nutrition-plans/plan-ai-actions";
import { PlanActions } from "@/components/nutrition-plans/plan-actions";
import { AssignPlanPatients } from "@/components/nutrition-plans/assign-plan-patients";
import { PlanRecipes } from "@/components/nutrition-plans/plan-recipes";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ArrowLeft, Pencil, ChefHat, UserPlus } from "lucide-react";
import { getCurrentUser, isPatientUser } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PlanExportButton } from "@/components/nutrition-plans/plan-export-button";
import { toPlanPdfInput } from "@/lib/plan-pdf-data";
import { shoppingListService } from "@/services/shopping-list-service";

interface Props {
    params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props) {
    const { id } = await params;
    const plan = await getNutritionPlanById(id).catch(() => null);
    const patients = (plan as any)?.patients?.map((p: any) => p.patient) ?? [];
    const names = patients.map((p: any) => `${p.firstName} ${p.lastName}`).join(", ") || "Sin asignar";
    return {
        title: plan?.title || "Plan alimentario",
        description: `Plan de alimentación para ${names}`,
    };
}

export default async function PlanDetailPage({ params }: Props) {
    const user = await getCurrentUser();
    if (!user) redirect("/auth/login");
    if (isPatientUser(user)) redirect("/paciente/dashboard");

    const { id } = await params;
    let plan;
    try {
        plan = await getNutritionPlanById(id);
    } catch {
        notFound();
    }

    if (!plan) notFound();

    const patients = await getPatients();
    const planPatients = (plan as any)?.patients?.map((p: any) => p.patient) ?? [];
    const patientIds = (plan as any)?.patients?.map((p: any) => p.patientId) ?? [];
    const names = planPatients.map((p: any) => `${p.firstName} ${p.lastName}`).join(", ");
    const shoppingLists = await shoppingListService.list({ nutritionPlanId: plan.id });
    const recipeUsage: Record<string, string[]> = {};
    for (const day of (plan as any).days ?? []) {
        for (const meal of day.meals ?? []) {
            if (!meal.recipeId) continue;
            const dayLabel = String(day.label).replace(/^d[ií]a\s*\d+\s*[-–—:]\s*/i, "");
            (recipeUsage[meal.recipeId] ??= []).push(`${dayLabel} · ${meal.label}`);
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-center gap-4 min-w-0">
                    <Button variant="ghost" size="icon" asChild>
                        <Link href="/dashboard/planes">
                            <ArrowLeft className="h-4 w-4" />
                        </Link>
                    </Button>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight break-words leading-snug">{plan.title}</h1>
                        <p className="text-muted-foreground text-sm break-words">
                            {names || <span className="italic">Sin pacientes asignados</span>}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <AssignPlanPatients
                        planId={plan.id}
                        patients={(patients as any[]).map((p) => ({
                            id: p.id,
                            firstName: p.firstName,
                            lastName: p.lastName,
                            email: p.email,
                            documentNumber: p.documentNumber,
                        }))}
                        selectedIds={patientIds}
                    />
                    <Button variant="outline" asChild>
                        <Link href={`/dashboard/planes/${plan.id}/edit`}>
                            <Pencil className="mr-2 h-4 w-4" />
                            Editar
                        </Link>
                    </Button>
                    <PlanExportButton
                        variant="outline"
                        label="Exportar PDF"
                        data={toPlanPdfInput(plan, {
                            patientName: names || "Paciente",
                            professionalName: user.fullName || "Mauro Acosta",
                            shoppingLists,
                        })}
                    />
                    <PlanActions
                        planId={plan.id}
                        planStatus={plan.status}
                        patientIds={patientIds}
                    />
                </div>
            </div>
            <PlanPreview plan={plan as any} />

            <PlanAIActions
                planId={plan.id}
                hasRecipes={((plan as any).recipes ?? []).length > 0}
            />

            <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-2 sm:space-y-0">
                    <CardTitle className="flex items-center gap-2">
                        <ChefHat className="h-5 w-5 text-muted-foreground" />
                        Recetas del plan
                    </CardTitle>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" asChild>
                            <Link href="/dashboard/recetas">
                                Ver todas las recetas
                            </Link>
                        </Button>
                    </div>
                </CardHeader>
                <CardContent>
                    <PlanRecipes recipes={(plan as any).recipes ?? []} usedIn={recipeUsage} />
                </CardContent>
            </Card>
        </div>
    );
}
