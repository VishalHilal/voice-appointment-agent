"use client";

import { useState } from "react";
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
  const [session, setSession] = useState<TokenResponse | null>(null);
  const [endedRoom, setEndedRoom] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <AppShell hideMobileHeader={Boolean(session)}>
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
          className={`${cardClass} mx-auto max-w-[720px] px-4 pb-5 pt-5 text-center sm:px-6 sm:pt-6`}
        >
          <div className="mx-auto flex h-36 w-36 items-center justify-center rounded-full bg-brand-soft/50 sm:h-48 sm:w-48">
            <div className="flex h-30 w-30 items-center justify-center rounded-full bg-brand-soft sm:h-40 sm:w-40">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-brand text-white sm:h-32 sm:w-32">
                <MicIcon className="h-12 w-12 sm:h-16 sm:w-16" />
              </div>
            </div>
          </div>

          <h2 className="mt-4 text-balance text-2xl font-bold tracking-tight sm:text-4xl">
            Ready when you are
          </h2>
          <p className="mx-auto mt-3 max-w-[34rem] text-pretty text-base leading-7 text-muted sm:text-lg">
            Join a browser voice call to verify your name and phone number,
            check open clinic slots (next 14 days), and book, reschedule, or
            cancel an appointment.
          </p>

          <button
            type="button"
            onClick={joinCall}
            disabled={loading}
            className="mt-5 inline-flex h-14 w-full max-w-72 items-center justify-center gap-3 rounded-full bg-brand text-lg font-semibold text-white transition duration-150 hover:bg-brand-dark hover:shadow-lg hover:shadow-brand/25 active:scale-[0.98] disabled:opacity-60"
          >
            <PhoneIcon className="h-6 w-6" />
            {loading ? "Connecting…" : "Join Call"}
          </button>

          {/* These describe what the agent can do; they are not buttons. */}
          <ul className="mt-6 grid grid-cols-3 divide-x divide-line border-b border-line pb-5">
            {actions.map(({ label, Icon }) => (
              <li
                key={label}
                className="flex flex-col items-center justify-center gap-1.5 text-sm font-medium sm:flex-row sm:gap-3 sm:text-base"
              >
                <Icon className="h-6 w-6 text-brand sm:h-7 sm:w-7" />
                {label}
              </li>
            ))}
          </ul>

          <p className="mt-4 flex items-center justify-center gap-2 text-sm text-muted">
            <MicIcon className="h-5 w-5 shrink-0" />
            Your browser will ask for microphone access.
          </p>
        </section>
      )}
    </AppShell>
  );
}
