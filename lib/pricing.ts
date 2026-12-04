/**
 * Tarifas de la consulta nutricional según la membresía del Jockey Gym Club.
 * Fuente única de verdad: la usan la landing, los dos flujos de reserva
 * (/reservar y /ingresar), el server action y las notificaciones.
 *
 * El precio siempre se calcula en el servidor al crear el turno; el cliente
 * solo lo muestra como referencia.
 */

export const MEMBERSHIP_PLANS = [
    "NONE",
    "MONTHLY",
    "QUARTERLY",
    "SEMIANNUAL",
    "ANNUAL",
] as const;

export type MembershipPlan = (typeof MEMBERSHIP_PLANS)[number];

export type PricingTier = "GENERAL" | "SOCIO_25" | "VIP_PLUS";

export const MEMBERSHIP_LABELS: Record<MembershipPlan, string> = {
    NONE: "No socio",
    MONTHLY: "Mensual",
    QUARTERLY: "Trimestral",
    SEMIANNUAL: "Semestral",
    ANNUAL: "Anual",
};

export const PRICES: Record<PricingTier, { first: number; control: number }> = {
    GENERAL: { first: 70000, control: 40000 },
    SOCIO_25: { first: 50000, control: 35000 },
    VIP_PLUS: { first: 35000, control: 25000 },
};

export const TIER_INFO: Record<
    PricingTier,
    { title: string; badge: string; description: string }
> = {
    GENERAL: {
        title: "Tarifa general",
        badge: "Precio de lista",
        description: "No socios y socios con membresía mensual o trimestral.",
    },
    SOCIO_25: {
        title: "Socio semestral o anual",
        badge: "25% de descuento",
        description:
            "Socios del Jockey Gym Club con membresía semestral o anual vigente, sin profesor personal.",
    },
    VIP_PLUS: {
        title: "Socio VIP+",
        badge: "Beneficio VIP",
        description:
            "Socios con membresía semestral o anual VIP+, que entrenan con un profesor personal del gimnasio.",
    },
};

export const PRICING_DISCLAIMER =
    "Las tarifas para socios requieren tener la membresía vigente, que se verifica en la consulta. Cada control se paga aparte. No se combinan con otras promociones.";

export const FIRST_CONSULTATION_INCLUDES = [
    {
        title: "Composición corporal con InBody",
        description: "Análisis con balanza InBody para conocer tu composición corporal.",
    },
    {
        title: "Antropometría básica",
        description: "Mediciones corporales y pliegues cutáneos que completan la evaluación.",
    },
    {
        title: "Plan nutricional personalizado",
        description: "Guía nutricional y estrategia alimentaria adaptada a tus objetivos y hábitos.",
    },
    {
        title: "Soporte y seguimiento",
        description: "Acompañamiento profesional para evaluar avances y hacer ajustes.",
    },
] as const;

export function isMembershipPlan(value: unknown): value is MembershipPlan {
    return typeof value === "string" && (MEMBERSHIP_PLANS as readonly string[]).includes(value);
}

/** El profesor personal (VIP+) solo cambia el precio en membresías semestrales o anuales. */
export function asksPersonalTrainer(plan: MembershipPlan | "" | null | undefined): boolean {
    return plan === "SEMIANNUAL" || plan === "ANNUAL";
}

export function resolveTier(plan: MembershipPlan, hasPersonalTrainer?: boolean | null): PricingTier {
    if (!asksPersonalTrainer(plan)) return "GENERAL";
    return hasPersonalTrainer ? "VIP_PLUS" : "SOCIO_25";
}

export function getPrice(tier: PricingTier, isFirstAppointment: boolean): number {
    return isFirstAppointment ? PRICES[tier].first : PRICES[tier].control;
}

export function formatARS(amount: number): string {
    return `$${amount.toLocaleString("es-AR")}`;
}

export function consultationLabel(isFirstAppointment: boolean): string {
    return isFirstAppointment ? "Primera consulta" : "Consulta de control";
}

/** Texto corto de la membresía declarada, para el dashboard y las notificaciones. */
export function describeMembership(
    plan: string | null | undefined,
    hasPersonalTrainer: boolean | null | undefined,
): string {
    if (!plan) return "Sin dato";
    if (!isMembershipPlan(plan)) return plan;
    if (plan === "NONE") return "No es socio del Jockey Gym Club";
    const base = `Socio Jockey · ${MEMBERSHIP_LABELS[plan]}`;
    if (!asksPersonalTrainer(plan)) return base;
    return hasPersonalTrainer ? `${base} VIP+ (con profesor personal)` : `${base} (sin profesor personal)`;
}

export function tierLabel(tier: string | null | undefined): string {
    if (tier === "GENERAL" || tier === "SOCIO_25" || tier === "VIP_PLUS") return TIER_INFO[tier].title;
    return "Sin dato";
}
