"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";

import { AppShell, cardClass } from "@/components/AppShell";
import { CallPanel } from "@/components/CallPanel";
import { CallSummaryView } from "@/components/CallSummaryView";
import {
  BanIcon,
  CalendarIcon,
  MicIcon,
  PhoneIcon,
  RefreshIcon,
} from "@/components/Icons";
import type { SessionUser } from "@/lib/auth";

type TokenResponse = {
  token: string;
  serverUrl: string;
  roomName: string;
};

const actions = [
  { label: "Book", Icon: CalendarIcon },
  { label: "Reschedule", Icon: RefreshIcon },
  { label: "Cancel", Icon: BanIcon },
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
          className="mx-auto mb-4 max-w-[720px] rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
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
        <section
          className={`${cardClass} mx-auto max-w-[720px] px-6 pb-5 pt-6 text-center`}
        >
          <div className="mx-auto flex h-44 w-44 items-center justify-center rounded-full bg-brand-soft/50">
            <div className="flex h-36 w-36 items-center justify-center rounded-full bg-brand-soft">
              <div className="flex h-28 w-28 items-center justify-center rounded-full bg-brand text-white">
                <MicIcon className="h-14 w-14" />
              </div>
            </div>
          </div>

          <h2 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
            Welcome, {user.name}
          </h2>
          <p className="mx-auto mt-2 max-w-[34rem] text-sm leading-6 text-muted sm:text-base">
            Start a voice call to check open clinic slots over the next 14 days
            and book, reschedule, or cancel your visit.
          </p>

          <button
            type="button"
            onClick={joinCall}
            disabled={loading}
            className="mt-5 inline-flex h-13 w-64 items-center justify-center gap-3 rounded-full bg-brand text-base font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
          >
            <PhoneIcon className="h-5 w-5" />
            {loading ? "Connecting…" : "Join Voice Call"}
          </button>

          <ul className="mt-6 grid grid-cols-3 divide-x divide-line border-b border-line pb-5">
            {actions.map(({ label, Icon }) => (
              <li
                key={label}
                className="flex items-center justify-center gap-2 text-sm font-medium text-muted"
              >
                <Icon className="h-4 w-4 text-brand" />
                {label}
              </li>
            ))}
          </ul>

          <p className="pt-4 text-xs text-muted">
            Your conversation transcript, tool actions, and summary are saved to{" "}
            <span className="font-semibold text-foreground">Call History</span>.
          </p>
        </section>
      )}
    </AppShell>
  );
}
