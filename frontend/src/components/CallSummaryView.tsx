"use client";

import { useEffect, useState } from "react";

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
      const maxAttempts = 6;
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
        await new Promise((r) => setTimeout(r, 800));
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
    <section className="flex flex-col gap-6 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-4 dark:border-zinc-800">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Call Ended · {roomName}
          </p>
          <h2 className="text-xl font-semibold">
            {data?.call.callerName
              ? `Summary for ${data.call.callerName}`
              : "Call Summary"}
          </h2>
        </div>
        <button
          onClick={onStartNewCall}
          className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          Start New Call
        </button>
      </div>

      {loading && !data && (
        <p className="text-sm text-zinc-500">Finalizing call summary…</p>
      )}

      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {error}
        </div>
      )}

      {data && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="flex flex-col gap-4">
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Summary
              </h3>
              <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                {data.call.summary ||
                  "Call closed. Summary will appear once the agent finalizes the session."}
              </p>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Caller Preferences
              </h3>
              {prefEntries.length === 0 ? (
                <p className="text-sm text-zinc-400">No preferences recorded.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {prefEntries.map(([key, value]) => (
                    <span
                      key={key}
                      className="rounded-md bg-zinc-100 px-2.5 py-1 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                    >
                      <span className="font-medium">{key}:</span>{" "}
                      {String(value)}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-6 pt-1 text-sm">
              <div>
                <span className="text-xs uppercase tracking-wide text-zinc-500">
                  Status:{" "}
                </span>
                <span className="font-medium capitalize">
                  {data.call.status}
                </span>
              </div>
              <div>
                <span className="text-xs uppercase tracking-wide text-zinc-500">
                  Est. Cost:{" "}
                </span>
                <span className="font-mono font-medium">
                  {data.call.estimatedCostUsd !== null
                    ? `$${data.call.estimatedCostUsd.toFixed(4)} USD`
                    : "Pending"}
                </span>
              </div>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Active Appointments ({data.appointments.length})
            </h3>
            {data.appointments.length === 0 ? (
              <p className="text-sm text-zinc-400">
                No active appointments on file for this caller.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {data.appointments.map((appt) => (
                  <li
                    key={appt.appointment_id}
                    className="rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800"
                  >
                    <div className="font-medium">
                      {new Date(appt.starts_at).toLocaleString(undefined, {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {appt.provider_name} · {appt.service_type}
                    </div>
                    {appt.notes && (
                      <div className="mt-1 text-xs text-zinc-500">
                        Notes: {appt.notes}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
