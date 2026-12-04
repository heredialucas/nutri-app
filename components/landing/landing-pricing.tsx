"use client";

import Link from "next/link";
import { motion, useInView } from "framer-motion";
import { useRef } from "react";
import { Activity, ArrowRight, ClipboardList, HeartHandshake, Ruler } from "lucide-react";
import {
  FIRST_CONSULTATION_INCLUDES,
  PRICES,
  PRICING_DISCLAIMER,
  TIER_INFO,
  formatARS,
  type PricingTier,
} from "@/lib/pricing";

const ease = [0.22, 1, 0.36, 1] as const;

const tiers: { id: PricingTier; who: string; highlight?: boolean }[] = [
  { id: "GENERAL", who: "Sin socio o con membresía mensual / trimestral" },
  { id: "SOCIO_25", who: "Membresía semestral o anual, sin profesor personal" },
  { id: "VIP_PLUS", who: "Membresía semestral o anual VIP+, con profesor personal", highlight: true },
];

const includeIcons = [Activity, Ruler, ClipboardList, HeartHandshake];

function TierCard({ tier, index }: { tier: (typeof tiers)[number]; index: number }) {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-80px" });
  const info = TIER_INFO[tier.id];
  const price = PRICES[tier.id];
  const dark = !!tier.highlight;

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 40 }}
      animate={isInView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.6, delay: index * 0.1, ease }}
      className={`relative flex flex-col gap-6 p-8 rounded-2xl border transition-shadow duration-500 ${
        dark
          ? "bg-[#1a1a1a] border-[#1a1a1a] text-white shadow-[0_12px_50px_rgba(0,0,0,0.18)]"
          : "bg-white border-[rgba(0,0,0,0.06)] text-[#1a1a1a] hover:shadow-[0_8px_40px_rgba(0,0,0,0.06)]"
      }`}
    >
      <div className="flex flex-col gap-3">
        <span
          className={`self-start rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.15em] ${
            dark ? "bg-white text-[#1a1a1a]" : tier.id === "GENERAL" ? "bg-[#f5f5f0] text-[#666]" : "bg-[#1a1a1a] text-white"
          }`}
        >
          {info.badge}
        </span>
        <h3 className="text-xl font-semibold m-0">{info.title}</h3>
        <p className={`text-sm leading-relaxed m-0 ${dark ? "text-white/70" : "text-[#666]"}`}>{tier.who}</p>
      </div>

      <div className={`flex flex-col gap-4 pt-6 border-t ${dark ? "border-white/15" : "border-[rgba(0,0,0,0.06)]"}`}>
        <div>
          <p className={`text-[11px] uppercase tracking-[0.15em] m-0 mb-1 ${dark ? "text-white/60" : "text-[#999]"}`}>
            Primera consulta
          </p>
          <p className="text-[clamp(2rem,3vw,2.5rem)] font-bold leading-none m-0">{formatARS(price.first)}</p>
        </div>
        <div>
          <p className={`text-[11px] uppercase tracking-[0.15em] m-0 mb-1 ${dark ? "text-white/60" : "text-[#999]"}`}>
            Cada control
          </p>
          <p className="text-2xl font-semibold leading-none m-0">{formatARS(price.control)}</p>
        </div>
      </div>
    </motion.div>
  );
}

export function LandingPricing() {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section id="tarifas" className="py-[clamp(60px,10vh,120px)] px-[clamp(20px,5vw,80px)] bg-[#fafaf8]">
      <div className="max-w-6xl mx-auto">
        <motion.div
          ref={ref}
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6, ease }}
          className="mb-16 max-w-2xl"
        >
          <p className="uppercase tracking-[0.3em] text-[#999] text-xs font-medium mb-4 m-0">
            Tarifas · Beneficios para socios Jockey Gym Club
          </p>
          <h2 className="text-[clamp(2rem,4vw,3.5rem)] font-bold text-[#1a1a1a] leading-tight m-0 mb-4">
            Entrenamiento y nutrición, en el mismo equipo
          </h2>
          <p className="text-base text-[#666] leading-relaxed m-0">
            Evaluación, plan nutricional y seguimiento adaptados a tus objetivos. Si sos socio del
            Jockey Gym Club, cuanto más larga es tu membresía, mejor es tu tarifa.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {tiers.map((tier, i) => (
            <TierCard key={tier.id} tier={tier} index={i} />
          ))}
        </div>

        <div className="mt-16 rounded-2xl border border-[rgba(0,0,0,0.06)] bg-white p-[clamp(24px,4vw,48px)]">
          <div className="max-w-xl mb-10">
            <h3 className="text-2xl font-bold text-[#1a1a1a] m-0 mb-2">¿Qué incluye tu primera consulta?</h3>
            <p className="text-sm text-[#666] leading-relaxed m-0">
              Una evaluación completa para conocer tu punto de partida y diseñar una estrategia que puedas
              sostener en el tiempo.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {FIRST_CONSULTATION_INCLUDES.map((item, i) => {
              const Icon = includeIcons[i] ?? Activity;
              return (
                <div key={item.title} className="flex flex-col gap-3">
                  <div className="flex items-center justify-center w-11 h-11 rounded-xl bg-[#f5f5f0] text-[#1a1a1a]">
                    <Icon size={20} strokeWidth={1.5} />
                  </div>
                  <h4 className="text-base font-semibold text-[#1a1a1a] m-0">{item.title}</h4>
                  <p className="text-sm text-[#666] leading-relaxed m-0">{item.description}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <p className="text-xs text-[#999] leading-relaxed m-0 max-w-2xl">{PRICING_DISCLAIMER}</p>
          <Link
            href="/reservar"
            className="inline-flex shrink-0 items-center justify-center gap-2 h-12 px-8 rounded-full bg-[#1a1a1a] text-white text-sm font-semibold no-underline transition-colors hover:bg-[#333]"
          >
            Reservá tu primera consulta
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </section>
  );
}
