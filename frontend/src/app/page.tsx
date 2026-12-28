"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";

import { AppShell, cardClass } from "@/components/AppShell";
import { CallPanel } from "@/components/CallPanel";
import { CallSummaryView } from "@/components/CallSummaryView";
import { DeskOverview } from "@/components/DeskOverview";
import { MicIcon, PhoneIcon } from "@/components/Icons";
import type { SessionUser } from "@/lib/auth";

type TokenResponse = {
  token: string;
  serverUrl: string;
  roomName: string;
};

const steps = [
  ["Confirm who you are", "Say your name and phone number. The agent reads them back."],
  ["Say what you need", "“Book me next Tuesday morning” or “Move my visit to Friday.”"],
  ["Check and confirm", "The change is saved after you say yes, and summarised after the call."],
];

export default function Home() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [session, setSession] = useState<TokenResponse | null>(null);
  const [endedRoom, setEndedRoom] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user?: SessionUser | null }) => {
        const u = data.user ?? null;
        setUser(u);
        setAuthChecked(true);
        if (!u) {
          router.replace("/login");
        }
      })
      .catch(() => setAuthChecked(true));
  }, [router]);

  const joinCall = async () => {
    setLoading(true);
    setError(null);
    setEndedRoom(null);
    try {
      const res = await fetch("/api/token", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to join call.");
      }
      setSession(data as TokenResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to join call.");
    } finally {
      setLoading(false);
    }
  };

  const endCall = () => {
    if (session) {
      setEndedRoom(session.roomName);
    }
    setSession(null);
  };

  if (!authChecked || !user) {
    return (
      <AppShell user={null}>
        <section className={`${cardClass} mx-auto max-w-md p-8 text-center text-sm text-muted`}>
          Redirecting to sign in…
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell user={user} hideMobileHeader={Boolean(session)}>
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {session ? (
        <LiveKitRoom
          token={session.token}
          serverUrl={session.serverUrl}
          connect={true}
          audio={true}
          video={false}
          onDisconnected={endCall}
        >
          <RoomAudioRenderer />
          <CallPanel roomName={session.roomName} onLeave={endCall} />
        </LiveKitRoom>
      ) : endedRoom ? (
        <CallSummaryView
          roomName={endedRoom}
          onStartNewCall={() => setEndedRoom(null)}
        />
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[1.7fr_1fr]">
          <section className={`${cardClass} overflow-hidden`}>
            <div className="flex flex-col items-center gap-6 bg-[#073f46] p-6 text-center text-white sm:flex-row sm:p-8 sm:text-left">
              <button
                type="button"
                onClick={joinCall}
                disabled={loading}
                aria-label="Start voice call"
                className="group relative flex h-24 w-24 shrink-0 items-center justify-center rounded-full bg-brand ring-8 ring-white/10 transition-all duration-200 hover:ring-[14px] active:scale-95 disabled:opacity-60"
              >
                <MicIcon className="h-10 w-10 transition-transform group-hover:scale-110" />
              </button>
              <div className="min-w-0">
                <p className="text-sm text-teal-200">Hello, {user.name}</p>
                <h3 className="mt-1 text-2xl font-bold tracking-tight">
                  Talk to the clinic assistant
                </h3>
                <p className="mt-1 text-sm leading-6 text-teal-50/80">
                  Book, move or cancel a visit in the next 14 days.
                </p>
                <button
                  type="button"
                  onClick={joinCall}
                  disabled={loading}
                  className="mt-4 inline-flex h-11 items-center gap-2 rounded-lg bg-white px-5 text-sm font-semibold text-brand-dark transition duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:opacity-60"
                >
                  <PhoneIcon className="h-4 w-4" />
                  {loading ? "Connecting…" : "Start voice call"}
                </button>
              </div>
            </div>

            <ol className="grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0">
              {steps.map(([title, text], i) => (
                <li key={title} className="p-5">
                  <span className="font-mono text-xs font-semibold text-brand-dark">
                    Step {i + 1}
                  </span>
                  <h4 className="mt-1 text-sm font-semibold">{title}</h4>
                  <p className="mt-1 text-sm leading-6 text-muted">{text}</p>
                </li>
              ))}
            </ol>
          </section>

          <DeskOverview />
        </div>
      )}
    </AppShell>
  );
}
