"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { AppShell, cardClass } from "@/components/AppShell";
import type { SessionUser } from "@/lib/auth";

type SlotItem = {
  slot_id: string;
  starts_at: string;
  ends_at: string;
  provider_name: string;
  service_type: string;
};

type AppointmentItem = {
  appointment_id: string;
  slot_id: string;
  status: string;
  notes: string | null;
  starts_at: string;
  ends_at: string;
  provider_name: string;
  service_type: string;
  caller_name: string;
};

function formatSlotDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function AppointmentsPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [notes, setNotes] = useState("");
  const [rescheduleTarget, setRescheduleTarget] = useState<string | null>(null);
  const [rescheduleSlot, setRescheduleSlot] = useState("");
  const [adminScopeAll, setAdminScopeAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadData = useCallback(async (allScope: boolean) => {
    const scopeParam = allScope ? "?scope=all" : "";
    const [apptRes, slotsRes] = await Promise.all([
      fetch(`/api/appointments${scopeParam}`),
      fetch("/api/slots"),
    ]);
    if (apptRes.ok) {
      const aData = (await apptRes.json()) as { appointments: AppointmentItem[] };
      setAppointments(aData.appointments);
    }
    if (slotsRes.ok) {
      const sData = (await slotsRes.json()) as { slots: SlotItem[] };
      setSlots(sData.slots);
      if (sData.slots.length > 0) {
        setSelectedSlot((prev) => prev || sData.slots[0].slot_id);
        setRescheduleSlot((prev) => prev || sData.slots[0].slot_id);
      }
    }
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user?: SessionUser | null }) => {
        const u = data.user ?? null;
        setUser(u);
        setAuthChecked(true);
        if (u) {
          void loadData(false);
        }
      })
      .catch(() => setAuthChecked(true));
  }, [loadData]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId: selectedSlot, notes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not book slot.");
      setNotes("");
      setMessage("Appointment booked.");
      await loadData(adminScopeAll);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Booking failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleReschedule = async (appointmentId: string) => {
    if (!rescheduleSlot) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/appointments/${encodeURIComponent(appointmentId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newSlotId: rescheduleSlot }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not reschedule.");
      setRescheduleTarget(null);
      setMessage("Appointment rescheduled.");
      await loadData(adminScopeAll);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reschedule failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (appointmentId: string) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/appointments/${encodeURIComponent(appointmentId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not cancel.");
      setMessage("Appointment cancelled.");
      await loadData(adminScopeAll);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      {!authChecked ? (
        <section className={`${cardClass} mx-auto max-w-2xl p-8 text-center text-sm text-muted`}>
          Loading account…
        </section>
      ) : !user ? (
        <section className={`${cardClass} mx-auto max-w-lg p-8 text-center`}>
          <h2 className="text-xl font-bold">Sign in to manage appointments</h2>
          <p className="mt-2 text-sm text-muted">
            View your bookings, reschedule, or book a slot manually with your account.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              href="/login"
              className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-xl border border-line px-5 py-2.5 text-sm font-semibold hover:bg-slate-50"
            >
              Sign up
            </Link>
          </div>
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
          <section className={`${cardClass} p-6`}>
            <h2 className="text-lg font-bold">Book a Slot</h2>
            <p className="mt-1 text-xs text-muted">
              Open clinic slots for the next 14 days (backed by PostgreSQL).
            </p>

            <form onSubmit={handleBook} className="mt-4 flex flex-col gap-3.5">
              <label className="flex flex-col gap-1 text-sm font-medium">
                Available Time
                <select
                  value={selectedSlot}
                  onChange={(e) => setSelectedSlot(e.target.value)}
                  className="rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-brand"
                >
                  {slots.length === 0 ? (
                    <option value="">No open slots</option>
                  ) : (
                    slots.map((s) => (
                      <option key={s.slot_id} value={s.slot_id}>
                        {formatSlotDate(s.starts_at)} · {s.provider_name}
                      </option>
                    ))
                  )}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-sm font-medium">
                Notes (optional)
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Annual checkup, follow-up..."
                  className="rounded-xl border border-line bg-white px-3.5 py-2 text-sm outline-none focus:border-brand"
                />
              </label>

              <button
                type="submit"
                disabled={busy || slots.length === 0}
                className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
              >
                {busy ? "Working…" : "Book Appointment"}
              </button>
            </form>
          </section>

          <section className={`${cardClass} p-6`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">
                {adminScopeAll ? "All Clinic Appointments" : "Your Appointments"}
              </h2>
              {user.role === "ADMIN" && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !adminScopeAll;
                    setAdminScopeAll(next);
                    void loadData(next);
                  }}
                  className="rounded-full border border-line px-3 py-1 text-xs font-semibold hover:bg-slate-50"
                >
                  {adminScopeAll ? "Show My Bookings" : "Admin: All Clinic Bookings"}
                </button>
              )}
            </div>

            {error && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {error}
              </div>
            )}
            {message && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
                {message}
              </div>
            )}

            {appointments.length === 0 ? (
              <p className="mt-4 text-sm text-muted">No appointments found.</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-3">
                {appointments.map((appt) => (
                  <li
                    key={appt.appointment_id}
                    className="rounded-xl border border-line p-4 text-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold">{formatSlotDate(appt.starts_at)}</p>
                        <p className="text-xs text-muted">
                          {appt.provider_name} · {appt.service_type}
                          {adminScopeAll ? ` · Caller: ${appt.caller_name}` : ""}
                        </p>
                        {appt.notes && (
                          <p className="mt-1 text-xs text-muted">Notes: {appt.notes}</p>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                          appt.status === "booked"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {appt.status}
                      </span>
                    </div>

                    {appt.status === "booked" && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setRescheduleTarget(
                              rescheduleTarget === appt.appointment_id
                                ? null
                                : appt.appointment_id,
                            )
                          }
                          className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold hover:bg-slate-50"
                        >
                          Reschedule
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleCancel(appt.appointment_id)}
                          className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {rescheduleTarget === appt.appointment_id && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                        <select
                          value={rescheduleSlot}
                          onChange={(e) => setRescheduleSlot(e.target.value)}
                          className="flex-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs outline-none focus:border-brand"
                        >
                          {slots.map((s) => (
                            <option key={s.slot_id} value={s.slot_id}>
                              {formatSlotDate(s.starts_at)} · {s.provider_name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busy || !rescheduleSlot}
                          onClick={() => void handleReschedule(appt.appointment_id)}
                          className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
                        >
                          Confirm New Time
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
