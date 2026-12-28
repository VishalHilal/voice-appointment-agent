"use client";

import { useEffect, useState } from "react";

import { cardClass } from "@/components/AppShell";
import {
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  DollarIcon,
  FileIcon,
  PhoneIcon,
  RefreshIcon,
  StethoscopeIcon,
  UserIcon,
} from "@/components/Icons";

type CallSummaryPayload = {
  call: {
    roomName: string;
    callerName: string | null;
    status: string;
    startedAt: string;
    endedAt: string | null;
    summary: string | null;
    preferences: Record<string, unknown>;
    estimatedCostUsd: number | null;
  };
  appointments: Array<{
    appointment_id: string;
    slot_id: string;
    status: string;
    starts_at: string;
    ends_at: string;
    provider_name: string;
    service_type: string;
    notes: string | null;
  }>;
};

function preferenceIcon(key: string) {
  if (/time|day|date/i.test(key)) return ClockIcon;
  if (/doctor|provider/i.test(key)) return StethoscopeIcon;
  return UserIcon;
}

export function CallSummaryView({
  roomName,
  onStartNewCall,
}: {
  roomName: string;
  onStartNewCall: () => void;
}) {
  const [data, setData] = useState<CallSummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadSummary() {
      const maxAttempts = 12;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const res = await fetch(`/api/calls/${encodeURIComponent(roomName)}`);
          if (res.ok) {
            const payload = (await res.json()) as CallSummaryPayload;
            if (!cancelled) {
              setData(payload);
              setError(null);
            }
            if (payload.call.endedAt || payload.call.summary) {
              break;
            }
          } else if (attempt === maxAttempts && !cancelled) {
            setError("Call summary is not available yet.");
          }
        } catch {
          if (attempt === maxAttempts && !cancelled) {
            setError("Could not reach the server to load call summary.");
          }
        }
        await new Promise((r) => setTimeout(r, 700));
      }
      if (!cancelled) {
        setLoading(false);
      }
    }

    loadSummary();
    return () => {
      cancelled = true;
    };
  }, [roomName]);

  const prefEntries = Object.entries(data?.call.preferences ?? {});

  return (
    <section className={`${cardClass} p-4 sm:p-6`}>
      <div className="flex flex-col items-center gap-4 border-b border-line pb-5 text-center md:flex-row md:justify-between md:text-left">
        <p className="flex items-center gap-3 text-sm text-muted sm:text-base">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 sm:h-14 sm:w-14">
            <PhoneIcon className="h-5 w-5 sm:h-6 sm:w-6" />
          </span>
          Call Ended · {roomName}
        </p>
        <h2 className="min-w-0 break-words text-xl font-bold tracking-tight sm:text-2xl">
          {data?.call.callerName
            ? `Summary for ${data.call.callerName}`
            : "Call Summary"}
        </h2>
        <button
          type="button"
          onClick={onStartNewCall}
          className="flex h-12 w-full items-center justify-center gap-3 rounded-full bg-brand px-7 font-semibold text-white transition duration-150 hover:bg-brand-dark hover:shadow-lg hover:shadow-brand/25 active:scale-[0.98] md:w-auto"
        >
          <RefreshIcon className="h-5 w-5" />
          Start New Call
        </button>
      </div>

      {loading && !data && (
        <p role="status" className="pt-5 text-muted">Finalizing call summary…</p>
      )}

      {error && (
        <div role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {error}
        </div>
      )}

      {data && (
        <div className="grid gap-6 pt-5 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4 break-words lg:border-r lg:border-line lg:pr-6">
            <div className="rounded-xl border border-line p-5">
              <h3 className="mb-3 flex items-center gap-3 text-lg font-semibold">
                <FileIcon className="h-7 w-7 text-brand" />
                Summary
              </h3>
              <p className="leading-7">
                {data.call.summary ||
                  "Call closed. Summary will appear once the agent finalizes the session."}
              </p>
            </div>

            <div className="rounded-xl border border-line p-5">
              <h3 className="mb-3 flex items-center gap-3 text-lg font-semibold">
                <UserIcon className="h-7 w-7 text-brand" />
                Caller Preferences
              </h3>
              {prefEntries.length === 0 ? (
                <p className="text-sm text-muted">No preferences recorded.</p>
              ) : (
                <div className="flex flex-wrap gap-3">
                  {prefEntries.map(([key, value]) => {
                    const Icon = preferenceIcon(key);
                    return (
                      <span key={key} className="flex items-center gap-2 rounded-full bg-brand-soft px-4 py-2 text-sm">
                        <Icon className="h-5 w-5 shrink-0 text-brand-dark" />
                        {key}: {String(value)}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            <dl className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center gap-4 rounded-xl border border-emerald-100 bg-emerald-50 p-5">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                  <CheckIcon className="h-7 w-7" />
                </span>
                <div>
                  <dt className="text-sm font-medium text-muted">Status:</dt>
                  <dd className="text-xl font-semibold capitalize text-emerald-700">{data.call.status}</dd>
                </div>
              </div>
              <div className="flex items-center gap-4 rounded-xl border border-sky-100 bg-sky-50 p-5">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-sky-600 text-white">
                  <DollarIcon className="h-7 w-7" />
                </span>
                <div>
                  <dt className="text-sm font-medium text-muted">Est. Cost:</dt>
                  <dd className="text-lg font-semibold tabular-nums xl:text-xl">
                    {data.call.estimatedCostUsd !== null
                      ? `$${data.call.estimatedCostUsd.toFixed(4)} USD`
                      : "Pending"}
                  </dd>
                </div>
              </div>
            </dl>
          </div>

          <div className="min-w-0">
            <h3 className="mb-4 flex items-center gap-3 text-lg font-semibold">
              <CalendarIcon className="h-7 w-7 text-brand" />
              Appointments ({data.appointments.length})
            </h3>
            {data.appointments.length === 0 ? (
              <p className="text-sm text-muted">
                No active appointments on file for this caller.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {data.appointments.map((appt) => {
                  const start = new Date(appt.starts_at);
                  return (
                    <li key={appt.appointment_id} className="flex flex-wrap items-start gap-4 rounded-xl border border-line p-4">
                      <div className="flex h-[76px] w-[76px] shrink-0 flex-col items-center justify-center rounded-lg bg-brand-soft">
                        <span className="text-3xl font-bold leading-8">{start.getDate()}</span>
                        <span className="text-sm font-semibold uppercase">
                          {start.toLocaleString("en-US", { month: "short" })}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1 pt-2">
                        <p className="font-semibold">
                          {start.toLocaleString("en-US", {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </p>
                        <p className="mt-1 text-sm text-muted">
                          {appt.provider_name} · {appt.service_type}
                        </p>
                        {appt.notes && (
                          <p className="mt-1 text-sm text-muted">Notes: {appt.notes}</p>
                        )}
                      </div>
                      <span className="flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-sm font-semibold capitalize text-emerald-800">
                        <CheckIcon className="h-4 w-4" />
                        {appt.status}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
