"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { needsLocation, useBooking } from "@/components/booking/booking-context";
import { PriceQuoteCard } from "@/components/booking/price-quote-card";
import { getPublicPriceQuote } from "@/app/actions/public-booking";
import {
  asksPersonalTrainer,
  resolveTier,
  type MembershipPlan,
} from "@/lib/pricing";

type GymAnswer = "yes" | "no" | null;

const membershipOptions: { id: MembershipPlan; label: string }[] = [
  { id: "MONTHLY", label: "Mensual" },
  { id: "QUARTERLY", label: "Trimestral" },
  { id: "SEMIANNUAL", label: "Semestral" },
  { id: "ANNUAL", label: "Anual" },
];

function OptionButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`h-12 px-4 rounded-xl border bg-white text-sm font-medium transition-all duration-200 cursor-pointer ${
        selected
          ? "border-[#1a1a1a] text-[#1a1a1a] shadow-[0_4px_20px_rgba(0,0,0,0.06)]"
          : "border-[rgba(0,0,0,0.08)] text-[#666] hover:border-[rgba(0,0,0,0.2)]"
      }`}
    >
      {children}
    </button>
  );
}

export default function MembresiaPage() {
  const { data, setMembership } = useBooking();
  const router = useRouter();

  const [gym, setGym] = useState<GymAnswer>(
    data.gymMembership === "" ? null : data.gymMembership === "NONE" ? "no" : "yes",
  );
  const [plan, setPlan] = useState<MembershipPlan | "">(
    data.gymMembership && data.gymMembership !== "NONE" ? data.gymMembership : "",
  );
  const [trainer, setTrainer] = useState<boolean | null>(data.hasPersonalTrainer);
  const [isFirst, setIsFirst] = useState<boolean | null>(null);

  useEffect(() => {
    if (needsLocation(data)) router.replace("/reservar/sede");
  }, [data, router]);

  const effectivePlan: MembershipPlan | "" = gym === "no" ? "NONE" : gym === "yes" ? plan : "";
  const needsTrainer = asksPersonalTrainer(effectivePlan);
  const complete = !!effectivePlan && (!needsTrainer || trainer !== null);
  const tier = complete ? resolveTier(effectivePlan as MembershipPlan, trainer) : null;

  // Si ya conocemos el DNI (paciente logueado), decimos si es primera consulta o control.
  useEffect(() => {
    if (!complete || !data.dni) {
      setIsFirst(null);
      return;
    }
    let active = true;
    getPublicPriceQuote({
      dni: data.dni,
      email: data.email || null,
      gymMembership: effectivePlan as MembershipPlan,
      hasPersonalTrainer: trainer,
    })
      .then((q) => active && setIsFirst(q.isFirstAppointment))
      .catch(() => active && setIsFirst(null));
    return () => {
      active = false;
    };
  }, [complete, effectivePlan, trainer, data.dni, data.email]);

  const handleContinue = () => {
    if (!complete) return;
    setMembership(effectivePlan as MembershipPlan, needsTrainer ? trainer : null);
    router.push("/reservar/horario");
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-[#1a1a1a] mb-2 m-0">
        ¿Entrenás en Jockey Gym Club?
      </h1>
      <p className="text-sm text-[#666] mb-6 m-0">
        Los socios del Jockey Gym Club con membresía semestral, anual o VIP+ tienen
        tarifa preferencial en la consulta nutricional.
      </p>

      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-3">
          <OptionButton
            selected={gym === "yes"}
            onClick={() => setGym("yes")}
          >
            Sí, soy socio
          </OptionButton>
          <OptionButton
            selected={gym === "no"}
            onClick={() => {
              setGym("no");
              setPlan("");
              setTrainer(null);
            }}
          >
            No
          </OptionButton>
        </div>

        {gym === "yes" && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-[#1a1a1a] m-0">
              ¿Qué membresía tenés pagada?
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {membershipOptions.map((opt) => (
                <OptionButton
                  key={opt.id}
                  selected={plan === opt.id}
                  onClick={() => {
                    setPlan(opt.id);
                    if (!asksPersonalTrainer(opt.id)) setTrainer(null);
                  }}
                >
                  {opt.label}
                </OptionButton>
              ))}
            </div>
          </div>
        )}

        {gym === "yes" && needsTrainer && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-[#1a1a1a] m-0">
              ¿Entrenás con un profesor personal del gimnasio (VIP+)?
            </p>
            <div className="grid grid-cols-2 gap-3">
              <OptionButton selected={trainer === true} onClick={() => setTrainer(true)}>
                Sí, soy VIP+
              </OptionButton>
              <OptionButton selected={trainer === false} onClick={() => setTrainer(false)}>
                No
              </OptionButton>
            </div>
          </div>
        )}

        {tier && <PriceQuoteCard tier={tier} isFirstAppointment={isFirst} />}
      </div>

      <div className="flex gap-3 mt-8">
        <Link
          href={data.type === "IN_PERSON" ? "/reservar/sede" : "/reservar"}
          className="inline-flex items-center justify-center h-11 px-6 rounded-lg border border-[rgba(0,0,0,0.1)] text-sm font-medium text-[#666] no-underline transition-colors hover:bg-[rgba(0,0,0,0.02)]"
        >
          Volver
        </Link>
        <button
          onClick={handleContinue}
          disabled={!complete}
          className={`inline-flex items-center justify-center h-11 px-8 rounded-lg text-sm font-semibold transition-colors flex-1 ${
            complete
              ? "bg-[#1a1a1a] text-white hover:bg-[#333] cursor-pointer"
              : "bg-[rgba(0,0,0,0.06)] text-[#999] cursor-not-allowed"
          }`}
        >
          Continuar
        </button>
      </div>
    </div>
  );
}
