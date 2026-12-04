"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, Suspense } from "react";
import {
  needsLocation,
  needsMembership,
  nextStepAfterLocation,
  useBooking,
} from "@/components/booking/booking-context";
import { getPublicAvailableSlots } from "@/app/actions/public-booking";
import AvailabilityCalendar from "@/components/booking/availability-calendar";
import { CalendarDays, Loader2 } from "lucide-react";

function HorarioForm() {
  const { data, setStep3 } = useBooking();
  const router = useRouter();
  const locationId = data.type === "IN_PERSON" ? data.locationId : null;
  const [selected, setSelected] = useState<string | null>(data.time || null);
  const [selectedDate, setSelectedDate] = useState<string>(
    data.date || (() => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    })()
  );
  const [slots, setSlots] = useState<{ time: string; available: boolean }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const blocked = needsLocation(data) || needsMembership(data);

  useEffect(() => {
    if (blocked) {
      router.replace(nextStepAfterLocation(data));
    }
  }, [blocked, data, router]);

  useEffect(() => {
    if (blocked) return;
    let active = true;
    async function loadSlots() {
      setLoading(true);
      setError(null);
      try {
        const result = await getPublicAvailableSlots(
          selectedDate,
          locationId,
          data.dni,
          data.email,
        );
        if (!active) return;
        setSlots(result);
        if (result.length === 0) {
          setError("No hay horarios disponibles para esa fecha. Elegí otro día en el calendario.");
        }
      } catch {
        if (active) setError("Error al cargar horarios. Intentá de nuevo.");
      } finally {
        if (active) setLoading(false);
      }
    }
    loadSlots();
    return () => {
      active = false;
    };
  }, [selectedDate, locationId, data.dni, data.email, blocked]);

  const handleContinue = () => {
    if (!selected) return;
    setStep3(selectedDate, selected);
    router.push("/reservar/datos");
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-[#1a1a1a] mb-2 m-0">
        Elegí fecha y horario
      </h1>
      <p className="text-sm text-[#666] mb-6 m-0">
        Seleccioná un día disponible en el calendario y luego el horario que mejor te quede.
      </p>

      {data.type === "IN_PERSON" && data.locationName && (
        <div className="mb-6 p-3 rounded-lg border border-[rgba(0,0,0,0.06)] bg-white text-sm">
          <span className="text-[#999]">Sede: </span>
          <span className="font-medium text-[#1a1a1a]">{data.locationName}</span>
          {data.locationAddress && (
            <span className="text-[#666]"> — {data.locationAddress}</span>
          )}
        </div>
      )}

      <div className="flex flex-col gap-1.5 mb-6">
        <label className="text-xs font-medium text-[#1a1a1a] uppercase tracking-[0.05em] flex items-center gap-1.5">
          <CalendarDays size={14} /> Fecha del turno
        </label>
        <AvailabilityCalendar
          locationId={locationId}
          dni={data.dni || undefined}
          email={data.email || undefined}
          selectedDate={selectedDate}
          onSelectDate={(nextDate) => {
            setSelectedDate(nextDate);
            setSelected(null);
          }}
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 gap-2 text-sm text-[#999]">
          <Loader2 size={16} className="animate-spin" />
          Cargando horarios...
        </div>
      ) : error ? (
        <div className="text-center py-12">
          <p className="text-sm text-[#999] m-0">{error}</p>
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 mb-6">
          {slots.map((slot) => (
            <button
              key={slot.time}
              disabled={!slot.available}
              onClick={() => setSelected(slot.time)}
              className={`h-12 rounded-lg border text-sm font-medium transition-all duration-200 ${
                !slot.available
                  ? "border-[rgba(0,0,0,0.04)] bg-[rgba(0,0,0,0.02)] text-[#ccc] cursor-not-allowed"
                  : selected === slot.time
                  ? "border-[#1a1a1a] bg-[#1a1a1a] text-white"
                  : "border-[rgba(0,0,0,0.1)] bg-white text-[#1a1a1a] hover:border-[rgba(0,0,0,0.2)] cursor-pointer"
              }`}
            >
              {slot.time}
            </button>
          ))}
        </div>
      )}

      <p className="text-xs text-[#999] mb-6 m-0">
        La primera consulta tiene una duración de 45 min (anamnesis, antropometría y evaluación completa).
        <br />
        Zona horaria: Argentina (GMT-3)
      </p>

      <div className="flex gap-3">
        <Link
          href="/reservar/membresia"
          className="inline-flex items-center justify-center h-11 px-6 rounded-lg border border-[rgba(0,0,0,0.1)] text-sm font-medium text-[#666] no-underline transition-colors hover:bg-[rgba(0,0,0,0.02)]"
        >
          Volver
        </Link>
        <button
          onClick={handleContinue}
          disabled={!selected}
          className={`inline-flex items-center justify-center h-11 px-8 rounded-lg text-sm font-semibold transition-colors flex-1 cursor-pointer ${
            selected
              ? "bg-[#1a1a1a] text-white hover:bg-[#333]"
              : "bg-[rgba(0,0,0,0.06)] text-[#999] cursor-not-allowed"
          }`}
        >
          Continuar
        </button>
      </div>
    </div>
  );
}

export default function HorarioPage() {
  return (
    <Suspense fallback={<div className="text-sm text-[#999]">Cargando...</div>}>
      <HorarioForm />
    </Suspense>
  );
}
