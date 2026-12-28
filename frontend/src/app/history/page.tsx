"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { AppShell, cardClass } from "@/components/AppShell";
import type { SessionUser } from "@/lib/auth";

type CallItem = {
  id: string;
  roomName: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  summary: string | null;
  preferences: Record<string, unknown>;
  transcript: Array<{ role: string; text: string }>;
  estimatedCostUsd: number | null;
  callerName: string | null;
};

export default function HistoryPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [calls, setCalls] = useState<CallItem[]>([]);
  const [adminScopeAll, setAdminScopeAll] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadCalls = useCallback(async (allScope: boolean) => {
    const scopeParam = allScope ? "?scope=all" : "";
    const res = await fetch(`/api/calls${scopeParam}`);
    if (res.ok) {
      const data = (await res.json()) as { calls: CallItem[] };
      setCalls(data.calls);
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
          void loadCalls(false);
        }
      })
      .catch(() => setAuthChecked(true));
  }, [loadCalls]);

  return (
    <AppShell>
      {!authChecked ? (
        <section className={`${cardClass} mx-auto max-w-2xl p-8 text-center text-sm text-muted`}>
          Loading call history…
        </section>
      ) : !user ? (
        <section className={`${cardClass} mx-auto max-w-lg p-8 text-center`}>
          <h2 className="text-xl font-bold">Sign in to view call history</h2>
          <p className="mt-2 text-sm text-muted">
            Your past voice call summaries, preferences, and estimated costs are isolated to your account.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              href="/login"
              className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark"
            >
              Sign in
            </Link>
          </div>
        </section>
      ) : (
        <section className={`${cardClass} mx-auto max-w-4xl p-6`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
            <div>
              <h2 className="text-xl font-bold">
                {adminScopeAll ? "All Clinic Call Logs" : "Your Call History"}
              </h2>
              <p className="text-xs text-muted">
                {adminScopeAll
                  ? "Admin view across all clinic voice sessions."
                  : "Strictly isolated to calls linked with your account."}
              </p>
            </div>
            {user.role === "ADMIN" && (
              <button
                type="button"
                onClick={() => {
                  const next = !adminScopeAll;
                  setAdminScopeAll(next);
                  void loadCalls(next);
                }}
                className="rounded-full border border-line px-3 py-1 text-xs font-semibold hover:bg-slate-50"
              >
                {adminScopeAll ? "Show My Calls" : "Admin: All Clinic Calls"}
              </button>
            )}
          </div>

          {calls.length === 0 ? (
            <p className="mt-5 text-sm text-muted">
              No voice calls recorded for this account yet. Start a call from Voice Desk!
            </p>
          ) : (
            <ul className="mt-5 flex flex-col gap-3">
              {calls.map((c) => {
                const prefEntries = Object.entries(c.preferences ?? {});
                return (
                  <li key={c.id} className="rounded-xl border border-line p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-muted">
                          {c.roomName}
                        </span>
                        <span className="text-xs text-muted">
                          · {new Date(c.startedAt).toLocaleString()}
                        </span>
                        {adminScopeAll && c.callerName && (
                          <span className="text-xs font-medium">· {c.callerName}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {c.estimatedCostUsd !== null && (
                          <span className="font-mono text-xs text-muted">
                            ${c.estimatedCostUsd.toFixed(4)} USD
                          </span>
                        )}
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-slate-700">
                          {c.status}
                        </span>
                      </div>
                    </div>

                    <p className="mt-2 text-sm leading-relaxed">
                      {c.summary || "No summary recorded for this call."}
                    </p>

                    {prefEntries.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {prefEntries.map(([k, v]) => (
                          <span
                            key={k}
                            className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                          >
                            {k}: {String(v)}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(expandedId === c.id ? null : c.id)
                        }
                        className="text-xs font-semibold text-brand hover:underline"
                      >
                        {expandedId === c.id
                          ? "Hide Transcript"
                          : `View Transcript (${c.transcript.length} turns)`}
                      </button>

                      {expandedId === c.id && (
                        <div className="mt-2.5 flex flex-col gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                          {c.transcript.length === 0 ? (
                            <p className="text-muted">No transcript turns captured.</p>
                          ) : (
                            c.transcript.map((turn, idx) => (
                              <div key={`${c.id}-${idx}`}>
                                <span className="font-semibold capitalize">
                                  {turn.role === "user" ? "You" : "Agent"}:{" "}
                                </span>
                                <span className="text-slate-700">{turn.text}</span>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </AppShell>
  );
}
