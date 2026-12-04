import {
    PRICES,
    PRICING_DISCLAIMER,
    TIER_INFO,
    formatARS,
    type PricingTier,
} from "@/lib/pricing";

/**
 * Resumen de tarifa para los flujos de reserva. Si se conoce si es primera
 * consulta o control (`isFirstAppointment`), se resalta ese importe.
 */
export function PriceQuoteCard({
    tier,
    isFirstAppointment,
    compact = false,
}: {
    tier: PricingTier;
    isFirstAppointment?: boolean | null;
    compact?: boolean;
}) {
    const info = TIER_INFO[tier];
    const price = PRICES[tier];
    const known = typeof isFirstAppointment === "boolean";

    const rows = [
        { label: "Primera consulta", amount: price.first, active: isFirstAppointment === true },
        { label: "Cada control", amount: price.control, active: isFirstAppointment === false },
    ];

    return (
        <div className="rounded-xl border border-[rgba(0,0,0,0.08)] bg-white p-4 text-left">
            <div className="flex items-center justify-between gap-3 mb-3">
                <p className="text-sm font-semibold text-[#1a1a1a] m-0">{info.title}</p>
                <span className="shrink-0 rounded-full bg-[#1a1a1a] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-white">
                    {info.badge}
                </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
                {rows.map((row) => (
                    <div
                        key={row.label}
                        className={`rounded-lg px-3 py-2.5 ${
                            row.active
                                ? "bg-[#1a1a1a] text-white"
                                : known
                                  ? "bg-[rgba(0,0,0,0.03)] text-[#999]"
                                  : "bg-[rgba(0,0,0,0.03)] text-[#1a1a1a]"
                        }`}
                    >
                        <p className="text-[10px] uppercase tracking-[0.08em] m-0 opacity-80">
                            {row.label}
                        </p>
                        <p className="text-lg font-bold m-0">{formatARS(row.amount)}</p>
                    </div>
                ))}
            </div>
            {known && (
                <p className="text-xs text-[#666] m-0 mt-2">
                    {isFirstAppointment
                        ? "Esta reserva es tu primera consulta."
                        : "Ya te atendiste antes: esta reserva es un control."}
                </p>
            )}
            {!compact && (
                <p className="text-[11px] leading-relaxed text-[#999] m-0 mt-3">{PRICING_DISCLAIMER}</p>
            )}
        </div>
    );
}
