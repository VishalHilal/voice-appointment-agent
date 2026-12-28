"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { AppShell, cardClass } from "@/components/AppShell";
import type { SessionUser } from "@/lib/auth";

type AdminSlot = {
  slot_id: string;
  starts_at: string;
  ends_at: string;
  provider_name: string;
  service_type: string;
  is_active: boolean;
  booked_by: string | null;
};

type AuditLogItem = {
  id: string;
  actor_email: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  ip_address: string | null;
  details: Record<string, unknown>;
  created_at: string;
};

export default function AdminPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [slots, setSlots] = useState<AdminSlot[]>([]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [startsAt, setStartsAt] = useState("");
  const [providerName, setProviderName] = useState("Dr. Mehta");
  const [serviceType, setServiceType] = useState("General Consultation");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    const [slotsRes, auditRes] = await Promise.all([
      fetch("/api/admin/slots"),
      fetch("/api/admin/audit"),
    ]);
    if (slotsRes.ok) {
      const sData = (await slotsRes.json()) as { slots: AdminSlot[] };
      setSlots(sData.slots);
    }
    if (auditRes.ok) {
      const aData = (await auditRes.json()) as { logs: AuditLogItem[] };
      setLogs(aData.logs);
    }
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user?: SessionUser | null }) => {
        const u = data.user ?? null;
        setUser(u);
        setAuthChecked(true);
        if (u?.role === "ADMIN") {
          void loadAdminData();
        }
      })
      .catch(() => setAuthChecked(true));
  }, [loadAdminData]);

  const handleCreateSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startsAt) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/slots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startsAt: new Date(startsAt).toISOString(),
          providerName,
          serviceType,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create slot.");
      setStartsAt("");
      setMessage("Slot created.");
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create slot.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSlot = async (slot: AdminSlot) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/slots/${encodeURIComponent(slot.slot_id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !slot.is_active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update slot.");
      setMessage(`Slot ${!slot.is_active ? "enabled" : "disabled"}.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to toggle slot.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      {!authChecked ? (
        <section className={`${cardClass} mx-auto max-w-2xl p-8 text-center text-sm text-muted`}>
          Checking permissions…
        </section>
      ) : !user || user.role !== "ADMIN" ? (
        <section className={`${cardClass} mx-auto max-w-lg p-8 text-center`}>
          <h2 className="text-xl font-bold">Admin access required</h2>
          <p className="mt-2 text-sm text-muted">
            Sign in with the seeded Demo Admin account (`admin@clinic.demo`) on `/login` to manage clinic slots and view audit logs.
          </p>
          <div className="mt-5 flex justify-center">
            <Link
              href="/login"
              className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              Go to Sign in
            </Link>
          </div>
        </section>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-6 lg:grid-cols-[1fr_1.6fr]">
            <section className={`${cardClass} p-6`}>
              <h2 className="text-lg font-bold">Add Clinic Slot</h2>
              <p className="mt-1 text-xs text-muted">
                Creates a 30-minute slot immediately available to voice &amp; web callers.
              </p>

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

              <form onSubmit={handleCreateSlot} className="mt-4 flex flex-col gap-3.5">
                <label className="flex flex-col gap-1 text-sm font-medium">
                  Start Date &amp; Time
                  <input
                    type="datetime-local"
                    required
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                    className="rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-brand"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium">
                  Provider
                  <input
                    type="text"
                    required
                    value={providerName}
                    onChange={(e) => setProviderName(e.target.value)}
                    className="rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-brand"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium">
                  Service Type
                  <input
                    type="text"
                    required
                    value={serviceType}
                    onChange={(e) => setServiceType(e.target.value)}
                    className="rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-brand"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
                >
                  {busy ? "Saving…" : "Create Slot"}
                </button>
              </form>
            </section>

            <section className={`${cardClass} p-6`}>
              <h2 className="text-lg font-bold">Manage Slots ({slots.length})</h2>
              <div className="mt-4 max-h-96 overflow-y-auto">
                <ul className="flex flex-col gap-2">
                  {slots.map((slot) => (
                    <li
                      key={slot.slot_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold">
                          {new Date(slot.starts_at).toLocaleString(undefined, {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </p>
                        <p className="text-xs text-muted">
                          {slot.provider_name} · {slot.service_type}
                          {slot.booked_by ? ` · Booked by ${slot.booked_by}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleSlot(slot)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          slot.is_active
                            ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                            : "bg-slate-200 text-slate-700 hover:bg-slate-300"
                        }`}
                      >
                        {slot.is_active ? "Active (Disable)" : "Disabled (Enable)"}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>

          <section className={`${cardClass} p-6`}>
            <h2 className="text-lg font-bold">Immutable Audit Log (Latest {logs.length})</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Actor</th>
                    <th className="py-2 pr-3">Resource</th>
                    <th className="py-2 pr-3">IP</th>
                    <th className="py-2">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} className="border-b border-line/60">
                      <td className="py-2 pr-3 whitespace-nowrap text-muted">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td className="py-2 pr-3 font-mono font-semibold">{log.action}</td>
                      <td className="py-2 pr-3">{log.actor_email || "anonymous"}</td>
                      <td className="py-2 pr-3 font-mono">
                        {log.resource_type}
                        {log.resource_id ? `:${log.resource_id.slice(0, 8)}` : ""}
                      </td>
                      <td className="py-2 pr-3 font-mono text-muted">{log.ip_address || "-"}</td>
                      <td className="py-2 font-mono text-muted">
                        {JSON.stringify(log.details)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
