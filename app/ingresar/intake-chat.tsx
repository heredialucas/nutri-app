"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
    Building2,
    CalendarDays,
    CheckCircle2,
    Loader2,
    MapPin,
    Send,
} from "lucide-react";
import {
    createPublicBooking,
    getActiveAppointmentByDni,
    getPublicAvailableSlots,
    getPublicPriceQuote,
    getPublicLocations,
    lookupMemberByDni,
} from "@/app/actions/public-booking";
import { registerOrActivateAccount } from "@/app/actions/activation";
import { isValidDni, normalizeDni } from "@/lib/dni";
import AvailabilityCalendar from "@/components/booking/availability-calendar";
import { formatInTimeZone } from "date-fns-tz";
import { es } from "date-fns/locale";
import {
    MEMBERSHIP_LABELS,
    PRICES,
    PRICING_DISCLAIMER,
    TIER_INFO,
    asksPersonalTrainer,
    consultationLabel,
    formatARS,
    resolveTier,
    type MembershipPlan,
    type PricingTier,
} from "@/lib/pricing";

const AR_TZ = "America/Argentina/Buenos_Aires";
const MEMBERSHIP_OPTIONS: MembershipPlan[] = ["MONTHLY", "QUARTERLY", "SEMIANNUAL", "ANNUAL"];

function formatDateLabel(date: string) {
    return formatInTimeZone(new Date(`${date}T12:00:00`), AR_TZ, "EEEE d 'de' MMMM", {
        locale: es,
    });
}

interface PublicLocation {
    id: string;
    name: string;
    address: string;
}

interface PendingAppointment {
    id: string;
    dateLabel: string;
    timeLabel: string;
    typeLabel: string;
    locationLabel: string | null;
    firstName: string;
    lastName: string;
    phone: string;
    mustSetPassword: boolean;
    isLoggedIn: boolean;
}

type Step =
    | "location"
    | "dni"
    | "name"
    | "phone"
    | "existing"
    | "gym"
    | "membership"
    | "trainer"
    | "slots"
    | "confirm"
    | "done";

interface Msg {
    id: number;
    role: "bot" | "user";
    text: string;
}

function todayString() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export default function IntakeChat() {
    const router = useRouter();
    const idRef = useRef(0);
    const startedRef = useRef(false);
    const bottomRef = useRef<HTMLDivElement | null>(null);

    const [messages, setMessages] = useState<Msg[]>([]);
    const [step, setStep] = useState<Step>("location");
    const [input, setInput] = useState("");
    const [error, setError] = useState<string | null>(null);

    const [dni, setDni] = useState("");
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [phone, setPhone] = useState("");
    const [member, setMember] = useState<{
        firstName?: string;
        lastName?: string;
        email?: string;
        phone?: string;
        birthDate?: string;
    }>({});

    const [locationId, setLocationId] = useState("");
    const [locationName, setLocationName] = useState("");
    const [locationAddress, setLocationAddress] = useState("");

    const [locations, setLocations] = useState<PublicLocation[]>([]);
    const [loadingLocations, setLoadingLocations] = useState(false);

    const [gymMembership, setGymMembership] = useState<MembershipPlan | "">("");
    const [hasTrainer, setHasTrainer] = useState<boolean | null>(null);
    const [quoting, setQuoting] = useState(false);
    const [quote, setQuote] = useState<{
        tier: PricingTier;
        price: number | null;
        isFirst: boolean | null;
    } | null>(null);

    const [pendingAppointment, setPendingAppointment] = useState<PendingAppointment | null>(null);
    const [replaceExisting, setReplaceExisting] = useState(false);

    const [selectedDate, setSelectedDate] = useState(todayString());
    const [slots, setSlots] = useState<{ time: string; available: boolean }[]>([]);
    const [selectedTime, setSelectedTime] = useState<string | null>(null);
    const [loadingSlots, setLoadingSlots] = useState(false);
    const [slotsError, setSlotsError] = useState<string | null>(null);

    const [submitting, setSubmitting] = useState(false);
    const [result, setResult] = useState<{
        accountCreated: boolean;
        mustSetPassword: boolean;
    } | null>(null);
    const [doneKind, setDoneKind] = useState<"booked" | "kept">("booked");

    const [password, setPassword] = useState("");
    const [repeatPassword, setRepeatPassword] = useState("");
    const [activating, setActivating] = useState(false);

    const push = (role: Msg["role"], text: string) => {
        setMessages((prev) => [...prev, { id: idRef.current++, role, text }]);
    };

    const pushBot = (text: string) => push("bot", text);
    const pushUser = (text: string) => push("user", text);

    const loadLocations = () => {
        setLoadingLocations(true);
        setError(null);
        getPublicLocations()
            .then((list) => {
                setLocations(list);
                if (list.length === 0) {
                    pushBot(
                        "Todavía no hay sucursales disponibles. Escribinos por WhatsApp para coordinar tu turno.",
                    );
                } else {
                    pushBot("¿En qué sucursal querés atenderte?");
                }
                setStep("location");
            })
            .catch(() => {
                setError("No pudimos cargar las sucursales.");
                setStep("location");
            })
            .finally(() => setLoadingLocations(false));
    };

    // Arranque de la conversación
    useEffect(() => {
        if (startedRef.current) return;
        startedRef.current = true;
        pushBot("¡Hola! Soy el asistente de Mauro Acosta. Vamos a reservar tu turno.");
        loadLocations();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages, step, slots, loadingSlots]);

    const goToDni = () => {
        pushBot("¿Cuál es tu DNI?");
        setStep("dni");
    };

    const goToPhone = () => {
        pushBot(
            "¿Cuál es tu número de celular? Lo usamos para contactarte por WhatsApp si necesitamos avisarte algo.",
        );
        setStep("phone");
    };

    // Antes de los horarios: membresía del Jockey Gym Club (define la tarifa).
    const startSlots = () => {
        pushBot(
            "¿Entrenás en Jockey Gym Club? Los socios con membresía semestral, anual o VIP+ tienen tarifa preferencial.",
        );
        setStep("gym");
    };

    const finishMembership = async (plan: MembershipPlan, trainer: boolean | null) => {
        setGymMembership(plan);
        setHasTrainer(trainer);
        const tier = resolveTier(plan, trainer);
        setQuoting(true);
        try {
            const q = await getPublicPriceQuote({
                dni,
                email: member.email,
                gymMembership: plan,
                hasPersonalTrainer: trainer,
            });
            setQuote({ tier: q.pricingTier, price: q.quotedPrice, isFirst: q.isFirstAppointment });
            pushBot(
                `Tu tarifa: ${consultationLabel(q.isFirstAppointment).toLowerCase()} ${formatARS(q.quotedPrice)} (${TIER_INFO[q.pricingTier].title.toLowerCase()}). Cada control: ${formatARS(PRICES[q.pricingTier].control)}.`,
            );
        } catch {
            setQuote({ tier, price: null, isFirst: null });
            pushBot(
                `Tu tarifa (${TIER_INFO[tier].title.toLowerCase()}): primera consulta ${formatARS(PRICES[tier].first)}, cada control ${formatARS(PRICES[tier].control)}.`,
            );
        }
        setQuoting(false);
        pushBot("Perfecto. Elegí el día y el horario que mejor te quede.");
        setStep("slots");
    };

    const answerGym = (isMember: boolean) => {
        if (quoting) return;
        setError(null);
        if (!isMember) {
            pushUser("No");
            void finishMembership("NONE", null);
            return;
        }
        pushUser("Sí, soy socio");
        pushBot("¿Qué membresía tenés pagada?");
        setStep("membership");
    };

    const answerMembership = (plan: MembershipPlan) => {
        if (quoting) return;
        pushUser(MEMBERSHIP_LABELS[plan]);
        setGymMembership(plan);
        if (asksPersonalTrainer(plan)) {
            pushBot("¿Entrenás con un profesor personal del gimnasio (VIP+)?");
            setStep("trainer");
            return;
        }
        void finishMembership(plan, null);
    };

    const answerTrainer = (trainer: boolean) => {
        if (quoting) return;
        pushUser(trainer ? "Sí, soy VIP+" : "No");
        void finishMembership(gymMembership as MembershipPlan, trainer);
    };

    const continueAfterDni = (
        knownFirst = firstName || member.firstName || "",
        knownLast = lastName || member.lastName || "",
        knownPhone = phone || member.phone || "",
    ) => {
        if (knownFirst && knownLast) {
            setFirstName(knownFirst);
            setLastName(knownLast);
            if (knownPhone && knownPhone.replace(/\D/g, "").length >= 6) {
                setPhone(knownPhone);
                startSlots();
                return;
            }
            goToPhone();
            return;
        }
        pushBot("¿Cuál es tu nombre y apellido?");
        setStep("name");
    };

    const submitDni = async () => {
        const value = normalizeDni(input);
        if (!isValidDni(value)) {
            setError("Ingresá un DNI válido (7 u 8 dígitos).");
            return;
        }
        setError(null);
        pushUser(value);
        setDni(value);
        setInput("");

        let knownFirst = "";
        let knownLast = "";
        let knownPhone = "";

        try {
            const found = await lookupMemberByDni(value);
            if (found) {
                setMember({
                    firstName: found.firstName,
                    lastName: found.lastName,
                    email: found.email,
                    phone: found.phone,
                    birthDate: found.birthDate,
                });
                if (found.firstName) {
                    setFirstName(found.firstName);
                    knownFirst = found.firstName;
                }
                if (found.lastName) {
                    setLastName(found.lastName);
                    knownLast = found.lastName;
                }
                if (found.phone) {
                    setPhone(found.phone);
                    knownPhone = found.phone;
                }
                if (found.firstName && found.lastName) {
                    pushBot(
                        "fromPatientRecord" in found && found.fromPatientRecord
                            ? `¡Hola de nuevo, ${found.firstName} ${found.lastName}!`
                            : `Te encontré en el padrón: ${found.firstName} ${found.lastName}.`,
                    );
                }
            }
        } catch {
            // silencioso: el padrón es opcional
        }

        // Regla: un solo turno activo por DNI
        try {
            const pending = await getActiveAppointmentByDni(value);
            if (pending) {
                setPendingAppointment(pending);
                if (pending.firstName && !knownFirst) setFirstName(pending.firstName);
                if (pending.lastName && !knownLast) setLastName(pending.lastName);
                if (pending.phone && !knownPhone) setPhone(pending.phone);
                pushBot(
                    `Ya tenés un turno reservado para el ${pending.dateLabel} a las ${pending.timeLabel} (${pending.typeLabel}).`,
                );
                pushBot("¿Querés cambiarlo por otro horario?");
                setStep("existing");
                return;
            }
        } catch {
            // si falla la consulta, se continúa con la reserva normal
        }

        continueAfterDni(knownFirst, knownLast, knownPhone);
    };

    const submitName = () => {
        const f = firstName.trim();
        const l = lastName.trim();
        if (!f || !l) {
            setError("Completá tu nombre y tu apellido.");
            return;
        }
        setError(null);
        pushUser(`${f} ${l}`);
        goToPhone();
    };

    const submitPhone = () => {
        const value = phone.trim();
        if (!value || value.replace(/\D/g, "").length < 6) {
            setError("Ingresá un número de celular válido.");
            return;
        }
        setError(null);
        pushUser(value);
        setPhone(value);
        startSlots();
    };

    const handleReschedule = () => {
        pushUser("Sí, quiero cambiarlo");
        setReplaceExisting(true);
        continueAfterDni();
    };

    const handleKeep = () => {
        pushUser("No, mantener el actual");
        setDoneKind("kept");
        setStep("done");
    };

    // Cargar horarios cuando entramos al paso de slots o cambia la fecha
    useEffect(() => {
        if (step !== "slots") return;
        let active = true;
        setLoadingSlots(true);
        setSlotsError(null);
        setSelectedTime(null);

        getPublicAvailableSlots(selectedDate, locationId, dni, member.email)
            .then((result) => {
                if (!active) return;
                setSlots(result);
                if (result.length === 0) {
                    setSlotsError("No hay horarios para ese día. Probá otra fecha.");
                }
            })
            .catch(() => {
                if (active) setSlotsError("No pudimos cargar los horarios. Reintentá.");
            })
            .finally(() => {
                if (active) setLoadingSlots(false);
            });

        return () => {
            active = false;
        };
    }, [step, selectedDate, locationId, dni, member.email]);

    const confirmSlot = () => {
        if (!selectedTime) return;
        setError(null);
        pushUser(`${formatDateLabel(selectedDate)} · ${selectedTime} hs`);
        pushBot("Revisá los datos y reservá tu turno.");
        setStep("confirm");
    };

    const submitBooking = async () => {
        setSubmitting(true);
        setError(null);
        try {
            const res = await createPublicBooking({
                firstName,
                lastName,
                dni,
                email: member.email,
                phone,
                birthDate: member.birthDate,
                type: "IN_PERSON",
                locationId,
                date: selectedDate,
                time: selectedTime!,
                gymMembership: gymMembership as MembershipPlan,
                hasPersonalTrainer: hasTrainer ?? undefined,
                replaceExisting,
            });
            setQuote({
                tier: res.pricingTier,
                price: res.quotedPrice,
                isFirst: res.isFirstAppointment,
            });
            setResult({
                accountCreated: !!res?.accountCreated,
                mustSetPassword: res?.mustSetPassword ?? true,
            });
            setDoneKind("booked");
            pushBot(
                `¡Listo! Tu turno quedó reservado (${consultationLabel(res.isFirstAppointment).toLowerCase()}: ${formatARS(res.quotedPrice)}). Mauro lo va a confirmar y te vamos a escribir por WhatsApp. Te esperamos.`,
            );
            setStep("done");
        } catch (err) {
            const msg =
                err instanceof Error ? err.message : "No pudimos reservar el turno.";
            setError(msg);
            pushBot(`No pude reservar: ${msg}`);
        } finally {
            setSubmitting(false);
        }
    };

    const chooseLocation = (loc: PublicLocation) => {
        setLocationId(loc.id);
        setLocationName(loc.name);
        setLocationAddress(loc.address);
        pushUser(loc.name);
        goToDni();
    };

    const resetAll = () => {
        setMessages([]);
        setDni("");
        setFirstName("");
        setLastName("");
        setPhone("");
        setMember({});
        setLocationId("");
        setLocationName("");
        setLocationAddress("");
        setPendingAppointment(null);
        setReplaceExisting(false);
        setGymMembership("");
        setHasTrainer(null);
        setQuote(null);
        setSelectedDate(todayString());
        setSlots([]);
        setSelectedTime(null);
        setResult(null);
        setError(null);
        setPassword("");
        setRepeatPassword("");
        setDoneKind("booked");
        loadLocations();
    };

    const isAlreadyLoggedIn = !!pendingAppointment?.isLoggedIn;
    const needsPassword =
        !isAlreadyLoggedIn &&
        (doneKind === "kept"
            ? (pendingAppointment?.mustSetPassword ?? true)
            : (result?.mustSetPassword ?? true));

    const handleInlineActivation = async (e: React.FormEvent) => {
        e.preventDefault();
        if (password.length < 8) {
            setError("La contraseña debe tener al menos 8 caracteres.");
            return;
        }
        if (password !== repeatPassword) {
            setError("Las contraseñas no coinciden.");
            return;
        }
        setActivating(true);
        setError(null);
        try {
            const res = await registerOrActivateAccount({
                dni,
                firstName: firstName.trim() || pendingAppointment?.firstName || "Paciente",
                lastName: lastName.trim() || pendingAppointment?.lastName || "Nuevo",
                password,
            });
            if (res?.error) {
                setError(res.error);
                return;
            }
            router.push(res.redirectTo || "/paciente/dashboard");
            router.refresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : "No pudimos activar tu cuenta.");
        } finally {
            setActivating(false);
        }
    };

    const loginWithDniHref = `/auth/login?${new URLSearchParams({
        dni,
        callbackUrl: "/paciente/dashboard",
    }).toString()}`;

    return (
        <div className="min-h-screen bg-[#fafaf8] flex flex-col">
            <header className="border-b border-[rgba(0,0,0,0.06)] bg-white">
                <div className="max-w-2xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
                    <Link href="/" aria-label="Ir al inicio" className="flex items-center no-underline shrink-0">
                        <Image
                            src="/images/iconMauroAcosta.png"
                            alt="Mauro Acosta"
                            width={688}
                            height={363}
                            priority
                            className="h-8 w-auto"
                        />
                    </Link>
                    <span className="text-xs text-[#999]">Reserva de turnos</span>
                </div>
            </header>

            <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-6 flex flex-col gap-4">
                <div className="flex-1 flex flex-col gap-3">
                    {messages.map((m) => (
                        <div
                            key={m.id}
                            className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                                m.role === "bot"
                                    ? "self-start bg-white border border-[rgba(0,0,0,0.06)] text-[#1a1a1a] rounded-bl-sm"
                                    : "self-end bg-[#1a1a1a] text-white rounded-br-sm"
                            }`}
                        >
                            {m.text}
                        </div>
                    ))}

                    {locationName && step !== "done" && (
                        <div className="self-start flex items-start gap-1.5 text-xs text-[#999] px-1">
                            <MapPin size={12} className="mt-0.5 shrink-0" />
                            <span>
                                {locationName} — {locationAddress}
                            </span>
                        </div>
                    )}

                    <div ref={bottomRef} />
                </div>

                {error && <p className="text-sm text-red-500 m-0">{error}</p>}

                {/* Área de interacción según el paso */}
                <div className="border-t border-[rgba(0,0,0,0.06)] pt-4">
                    {step === "location" && (
                        <div className="flex flex-col gap-2">
                            {loadingLocations ? (
                                <div className="flex items-center gap-2 text-sm text-[#999] py-4">
                                    <Loader2 size={16} className="animate-spin" /> Buscando sucursales...
                                </div>
                            ) : (
                                locations.map((loc) => (
                                    <button
                                        key={loc.id}
                                        onClick={() => chooseLocation(loc)}
                                        className="flex items-center gap-3 p-4 rounded-xl border border-[rgba(0,0,0,0.1)] bg-white text-left hover:border-[#1a1a1a] transition-colors cursor-pointer"
                                    >
                                        <Building2 size={18} strokeWidth={1.5} className="shrink-0" />
                                        <span>
                                            <span className="block text-sm font-medium text-[#1a1a1a]">{loc.name}</span>
                                            <span className="block text-xs text-[#666]">{loc.address}</span>
                                        </span>
                                    </button>
                                ))
                            )}
                        </div>
                    )}

                    {step === "dni" && (
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                submitDni();
                            }}
                            className="flex items-center gap-2"
                        >
                            <input
                                autoFocus
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                inputMode="numeric"
                                placeholder="Tu DNI, sin puntos"
                                className="h-11 flex-1 px-4 rounded-lg border border-[rgba(0,0,0,0.1)] bg-white text-base text-[#1a1a1a] outline-none transition-colors focus:border-[#1a1a1a]"
                            />
                            <button
                                type="submit"
                                className="h-11 w-11 shrink-0 rounded-lg bg-[#1a1a1a] text-white flex items-center justify-center hover:bg-[#333] transition-colors cursor-pointer"
                                aria-label="Enviar"
                            >
                                <Send size={16} />
                            </button>
                        </form>
                    )}

                    {step === "name" && (
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                submitName();
                            }}
                            className="flex flex-col gap-3"
                        >
                            <div className="grid grid-cols-2 gap-3">
                                <input
                                    autoFocus
                                    value={firstName}
                                    onChange={(e) => setFirstName(e.target.value)}
                                    placeholder="Nombre"
                                    autoComplete="given-name"
                                    className="h-11 px-4 rounded-lg border border-[rgba(0,0,0,0.1)] bg-white text-base text-[#1a1a1a] outline-none transition-colors focus:border-[#1a1a1a]"
                                />
                                <input
                                    value={lastName}
                                    onChange={(e) => setLastName(e.target.value)}
                                    placeholder="Apellido"
                                    autoComplete="family-name"
                                    className="h-11 px-4 rounded-lg border border-[rgba(0,0,0,0.1)] bg-white text-base text-[#1a1a1a] outline-none transition-colors focus:border-[#1a1a1a]"
                                />
                            </div>
                            <button
                                type="submit"
                                className="h-11 rounded-lg bg-[#1a1a1a] text-white text-sm font-semibold hover:bg-[#333] transition-colors cursor-pointer"
                            >
                                Continuar
                            </button>
                        </form>
                    )}

                    {step === "phone" && (
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                submitPhone();
                            }}
                            className="flex items-center gap-2"
                        >
                            <input
                                autoFocus
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                type="tel"
                                inputMode="tel"
                                autoComplete="tel"
                                placeholder="Tu celular, con código de área"
                                className="h-11 flex-1 px-4 rounded-lg border border-[rgba(0,0,0,0.1)] bg-white text-base text-[#1a1a1a] outline-none transition-colors focus:border-[#1a1a1a]"
                            />
                            <button
                                type="submit"
                                className="h-11 w-11 shrink-0 rounded-lg bg-[#1a1a1a] text-white flex items-center justify-center hover:bg-[#333] transition-colors cursor-pointer"
                                aria-label="Enviar"
                            >
                                <Send size={16} />
                            </button>
                        </form>
                    )}

                    {step === "existing" && pendingAppointment && (
                        <div className="flex flex-col gap-3">
                            <div className="rounded-xl border border-[rgba(0,0,0,0.06)] bg-white p-4 text-sm flex flex-col gap-2">
                                <Row label="Fecha" value={pendingAppointment.dateLabel} />
                                <Row label="Horario" value={`${pendingAppointment.timeLabel} hs`} />
                                <Row label="Modalidad" value={pendingAppointment.typeLabel} />
                                {pendingAppointment.locationLabel && (
                                    <Row label="Sede" value={pendingAppointment.locationLabel} />
                                )}
                            </div>
                            <button
                                onClick={handleReschedule}
                                className="h-11 rounded-lg bg-[#1a1a1a] text-white text-sm font-semibold hover:bg-[#333] transition-colors cursor-pointer"
                            >
                                Sí, cambiar el turno
                            </button>
                            <button
                                onClick={handleKeep}
                                className="h-11 rounded-lg border border-[rgba(0,0,0,0.1)] text-sm font-medium text-[#666] hover:bg-[rgba(0,0,0,0.02)] transition-colors cursor-pointer"
                            >
                                No, mantener el actual
                            </button>
                        </div>
                    )}

                    {step === "gym" && (
                        <div className="grid grid-cols-2 gap-3">
                            <ChoiceButton disabled={quoting} onClick={() => answerGym(true)}>Sí, soy socio</ChoiceButton>
                            <ChoiceButton disabled={quoting} onClick={() => answerGym(false)}>No</ChoiceButton>
                        </div>
                    )}

                    {step === "membership" && (
                        <div className="grid grid-cols-2 gap-3">
                            {MEMBERSHIP_OPTIONS.map((plan) => (
                                <ChoiceButton key={plan} disabled={quoting} onClick={() => answerMembership(plan)}>
                                    {MEMBERSHIP_LABELS[plan]}
                                </ChoiceButton>
                            ))}
                        </div>
                    )}

                    {step === "trainer" && (
                        <div className="grid grid-cols-2 gap-3">
                            <ChoiceButton disabled={quoting} onClick={() => answerTrainer(true)}>Sí, soy VIP+</ChoiceButton>
                            <ChoiceButton disabled={quoting} onClick={() => answerTrainer(false)}>No</ChoiceButton>
                        </div>
                    )}

                    {step === "slots" && (
                        <div className="flex flex-col gap-4">
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium text-[#1a1a1a] uppercase tracking-[0.05em] flex items-center gap-1.5">
                                    <CalendarDays size={13} /> Fecha
                                </label>
                                <AvailabilityCalendar
                                    locationId={locationId}
                                    dni={dni}
                                    email={member.email}
                                    selectedDate={selectedDate}
                                    onSelectDate={setSelectedDate}
                                />
                            </div>

                            {loadingSlots ? (
                                <div className="flex items-center gap-2 text-sm text-[#999] py-4">
                                    <Loader2 size={16} className="animate-spin" /> Buscando horarios...
                                </div>
                            ) : slotsError ? (
                                <p className="text-sm text-[#999] m-0">{slotsError}</p>
                            ) : (
                                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                                    {slots.map((slot) => (
                                        <button
                                            key={slot.time}
                                            disabled={!slot.available}
                                            onClick={() => setSelectedTime(slot.time)}
                                            className={`h-11 rounded-lg border text-sm font-medium transition-all duration-200 ${
                                                !slot.available
                                                    ? "border-[rgba(0,0,0,0.04)] bg-[rgba(0,0,0,0.02)] text-[#ccc] cursor-not-allowed"
                                                    : selectedTime === slot.time
                                                      ? "border-[#1a1a1a] bg-[#1a1a1a] text-white"
                                                      : "border-[rgba(0,0,0,0.1)] bg-white text-[#1a1a1a] hover:border-[rgba(0,0,0,0.2)] cursor-pointer"
                                            }`}
                                        >
                                            {slot.time}
                                        </button>
                                    ))}
                                </div>
                            )}

                            <p className="text-xs text-[#999] m-0">
                                La primera consulta dura 45 min. Zona horaria Argentina (GMT-3).
                            </p>

                            <button
                                onClick={confirmSlot}
                                disabled={!selectedTime}
                                className={`h-11 rounded-lg text-sm font-semibold transition-colors ${
                                    selectedTime
                                        ? "bg-[#1a1a1a] text-white hover:bg-[#333] cursor-pointer"
                                        : "bg-[rgba(0,0,0,0.06)] text-[#999] cursor-not-allowed"
                                }`}
                            >
                                Continuar
                            </button>
                        </div>
                    )}

                    {step === "confirm" && (
                        <div className="flex flex-col gap-3">
                            <div className="rounded-xl border border-[rgba(0,0,0,0.06)] bg-white p-4 text-sm flex flex-col gap-2">
                                <Row label="Nombre" value={`${firstName} ${lastName}`} />
                                <Row label="DNI" value={dni} />
                                <Row label="Celular" value={phone} />
                                <Row label="Modalidad" value="Presencial" />
                                {locationName && (
                                    <Row label="Sede" value={`${locationName} — ${locationAddress}`} />
                                )}
                                <Row label="Fecha" value={formatDateLabel(selectedDate)} />
                                <Row label="Horario" value={`${selectedTime} hs`} />
                                {quote && (
                                    <Row
                                        label="Tarifa"
                                        value={
                                            quote.price !== null && quote.isFirst !== null
                                                ? `${consultationLabel(quote.isFirst)} ${formatARS(quote.price)}`
                                                : `${formatARS(PRICES[quote.tier].first)} / control ${formatARS(PRICES[quote.tier].control)}`
                                        }
                                    />
                                )}
                                {quote && (
                                    <p className="text-[11px] leading-relaxed text-[#999] m-0 pt-1">
                                        {TIER_INFO[quote.tier].title}. {PRICING_DISCLAIMER}
                                    </p>
                                )}
                                {replaceExisting && (
                                    <p className="text-xs text-[#eab308] m-0 pt-1">
                                        Se reemplazará tu turno anterior.
                                    </p>
                                )}
                            </div>
                            <button
                                onClick={submitBooking}
                                disabled={submitting}
                                className="h-11 rounded-lg bg-[#1a1a1a] text-white text-sm font-semibold hover:bg-[#333] transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                            >
                                {submitting && <Loader2 size={16} className="animate-spin" />}
                                {submitting
                                    ? "Reservando..."
                                    : replaceExisting
                                      ? "Reservar cambio"
                                      : "Reservar turno"}
                            </button>
                            <button
                                onClick={() => {
                                    setError(null);
                                    pushBot("Elegí otro día u horario.");
                                    setStep("slots");
                                }}
                                disabled={submitting}
                                className="h-11 rounded-lg border border-[rgba(0,0,0,0.1)] text-sm font-medium text-[#666] hover:bg-[rgba(0,0,0,0.02)] transition-colors cursor-pointer disabled:opacity-60"
                            >
                                Elegir otro horario
                            </button>
                        </div>
                    )}

                    {step === "done" && (
                        <div className="flex flex-col gap-3">
                            <div className="flex items-center gap-2 text-[#22c55e] text-sm font-medium">
                                <CheckCircle2 size={18} />
                                {doneKind === "kept" ? "Turno vigente" : "Turno reservado"}
                            </div>
                            {doneKind === "kept" && pendingAppointment && (
                                <p className="text-sm text-[#666] m-0">
                                    Mantenemos tu turno del {pendingAppointment.dateLabel} a las{" "}
                                    {pendingAppointment.timeLabel} hs.
                                </p>
                            )}

                            {needsPassword ? (
                                <form
                                    onSubmit={handleInlineActivation}
                                    className="rounded-xl border border-[rgba(0,0,0,0.08)] bg-white p-4 flex flex-col gap-3"
                                >
                                    <div>
                                        <p className="text-sm font-semibold text-[#1a1a1a] m-0 mb-1">
                                            Creá tu contraseña para entrar a tu panel
                                        </p>
                                        <p className="text-xs text-[#666] m-0">
                                            Vas a ingresar siempre con tu DNI ({dni}) y esta contraseña para ver y gestionar tus turnos.
                                        </p>
                                    </div>
                                    <input
                                        type="password"
                                        required
                                        minLength={8}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        placeholder="Contraseña (mínimo 8 caracteres)"
                                        className="h-11 px-4 rounded-lg border border-[rgba(0,0,0,0.1)] bg-white text-base text-[#1a1a1a] outline-none transition-colors focus:border-[#1a1a1a]"
                                    />
                                    <input
                                        type="password"
                                        required
                                        minLength={8}
                                        value={repeatPassword}
                                        onChange={(e) => setRepeatPassword(e.target.value)}
                                        placeholder="Repetir contraseña"
                                        className="h-11 px-4 rounded-lg border border-[rgba(0,0,0,0.1)] bg-white text-base text-[#1a1a1a] outline-none transition-colors focus:border-[#1a1a1a]"
                                    />
                                    <button
                                        type="submit"
                                        disabled={activating}
                                        className="h-11 rounded-lg bg-[#1a1a1a] text-white text-sm font-semibold hover:bg-[#333] transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                                    >
                                        {activating && <Loader2 size={16} className="animate-spin" />}
                                        {activating ? "Guardando..." : "Guardar contraseña e ir a mi panel"}
                                    </button>
                                </form>
                            ) : (
                                <button
                                    onClick={() =>
                                        router.push(
                                            isAlreadyLoggedIn ? "/paciente/dashboard" : loginWithDniHref,
                                        )
                                    }
                                    className="h-11 rounded-lg bg-[#1a1a1a] text-white text-sm font-semibold hover:bg-[#333] transition-colors cursor-pointer"
                                >
                                    {isAlreadyLoggedIn ? "Ir a mi panel" : "Iniciar sesión e ir a mi panel"}
                                </button>
                            )}

                            <button
                                onClick={resetAll}
                                className="h-11 rounded-lg border border-[rgba(0,0,0,0.1)] text-sm font-medium text-[#666] hover:bg-[rgba(0,0,0,0.02)] transition-colors cursor-pointer"
                            >
                                Reservar otro turno
                            </button>
                        </div>
                    )}
                </div>
            </main>
        </div>
    );
}

function ChoiceButton({
    onClick,
    disabled,
    children,
}: {
    onClick: () => void;
    disabled?: boolean;
    children: React.ReactNode;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            className="disabled:opacity-60 h-11 rounded-xl border border-[rgba(0,0,0,0.1)] bg-white px-4 text-sm font-medium text-[#1a1a1a] hover:border-[#1a1a1a] transition-colors cursor-pointer"
        >
            {children}
        </button>
    );
}

function Row({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-center justify-between gap-4">
            <span className="text-xs text-[#999] uppercase tracking-[0.05em] shrink-0">{label}</span>
            <span className="text-sm font-medium text-[#1a1a1a] text-right break-words">{value}</span>
        </div>
    );
}
