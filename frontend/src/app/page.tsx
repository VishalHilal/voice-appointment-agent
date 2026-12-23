"use client";

import { useState } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";

import { CallPanel } from "@/components/CallPanel";
import { CallSummaryView } from "@/components/CallSummaryView";

type TokenResponse = {
  token: string;
  serverUrl: string;
  roomName: string;
};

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
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 px-6 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">
          AI Appointment-Booking Voice Agent
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Speak naturally to book, view, reschedule, or cancel appointments.
        </p>
      </header>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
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
        <div className="rounded-xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-2 text-lg font-semibold">Ready when you are</h2>
          <p className="mb-5 text-sm text-zinc-600 dark:text-zinc-400">
            Join a browser voice call to verify your name and phone number,
            check open clinic slots (next 14 days), and book, reschedule, or
            cancel an appointment.
          </p>
          <button
            onClick={joinCall}
            disabled={loading}
            className="rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {loading ? "Connecting…" : "Join Call"}
          </button>
        </div>
      )}
    </main>
  );
}
