"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { asksPersonalTrainer, type MembershipPlan } from "@/lib/pricing";

export interface LoggedPatient {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    birthDate: string;
    dni: string;
}

export interface BookingData {
    type: "ONLINE" | "IN_PERSON";
    locationId: string;
    locationName: string;
    locationAddress: string;
    firstName: string;
    lastName: string;
    dni: string;
    email: string;
    phone: string;
    birthDate: string;
    goal: string;
    date: string;
    time: string;
    /** Membresía declarada del Jockey Gym Club ("" = todavía sin responder). */
    gymMembership: MembershipPlan | "";
    /** Solo aplica a membresías semestrales/anuales (VIP+). */
    hasPersonalTrainer: boolean | null;
    replaceExisting?: boolean;
}

interface BookingContextType {
    data: BookingData;
    loggedPatient: LoggedPatient | null;
    setStep1: (type: "ONLINE" | "IN_PERSON") => void;
    setStep2: (datos: Partial<BookingData>) => void;
    setStep3: (date: string, time: string) => void;
    setLocation: (locationId: string, locationName: string, locationAddress: string) => void;
    setMembership: (gymMembership: MembershipPlan, hasPersonalTrainer: boolean | null) => void;
    reset: () => void;
}

function todayString() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function buildInitialData(loggedPatient: LoggedPatient | null): BookingData {
    if (loggedPatient) {
        return {
            type: "IN_PERSON",
            locationId: "",
            locationName: "",
            locationAddress: "",
            firstName: loggedPatient.firstName,
            lastName: loggedPatient.lastName,
            dni: loggedPatient.dni,
            email: loggedPatient.email,
            phone: loggedPatient.phone,
            birthDate: loggedPatient.birthDate,
            goal: "",
            date: todayString(),
            time: "",
            gymMembership: "",
            hasPersonalTrainer: null,
        };
    }
    return {
        type: "IN_PERSON",
        locationId: "",
        locationName: "",
        locationAddress: "",
        firstName: "",
        lastName: "",
        dni: "",
        email: "",
        phone: "",
        birthDate: "",
        goal: "",
        date: "",
        time: "",
        gymMembership: "",
        hasPersonalTrainer: null,
    };
}

const BookingContext = createContext<BookingContextType | null>(null);

interface BookingProviderProps {
    children: ReactNode;
    loggedPatient?: LoggedPatient | null;
}

export function BookingProvider({ children, loggedPatient = null }: BookingProviderProps) {
    const [data, setData] = useState<BookingData>(() => buildInitialData(loggedPatient));

    const setStep1 = (type: "ONLINE" | "IN_PERSON") => {
        setData((prev) => ({ ...prev, type }));
    };

    const setStep2 = (datos: Partial<BookingData>) => {
        setData((prev) => ({ ...prev, ...datos }));
    };

    const setStep3 = (date: string, time: string) => {
        setData((prev) => ({ ...prev, date, time }));
    };

    const setLocation = (locationId: string, locationName: string, locationAddress: string) => {
        setData((prev) => ({ ...prev, locationId, locationName, locationAddress }));
    };

    const setMembership = (gymMembership: MembershipPlan, hasPersonalTrainer: boolean | null) => {
        setData((prev) => ({
            ...prev,
            gymMembership,
            hasPersonalTrainer: asksPersonalTrainer(gymMembership) ? hasPersonalTrainer : null,
        }));
    };

    const reset = () => setData(buildInitialData(loggedPatient));

    return (
        <BookingContext.Provider value={{ data, loggedPatient, setStep1, setStep2, setStep3, setLocation, setMembership, reset }}>
            {children}
        </BookingContext.Provider>
    );
}

export function useBooking() {
    const ctx = useContext(BookingContext);
    if (!ctx) throw new Error("useBooking must be used within BookingProvider");
    return ctx;
}

export function needsLocation(data: BookingData) {
    return data.type === "IN_PERSON" && !data.locationId;
}

export function needsMembership(data: BookingData) {
    if (!data.gymMembership) return true;
    return asksPersonalTrainer(data.gymMembership) && data.hasPersonalTrainer === null;
}

/** Siguiente paso después de elegir tipo/sede. */
export function nextStepAfterLocation(data: BookingData) {
    if (needsLocation(data)) return "/reservar/sede";
    if (needsMembership(data)) return "/reservar/membresia";
    return "/reservar/horario";
}
