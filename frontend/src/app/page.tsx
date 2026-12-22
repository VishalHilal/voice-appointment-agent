"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useDataChannel,
  useLocalParticipant,
  useTranscriptions,
} from "@livekit/components-react";

type ToolEvent = {
  id: string;
  tool: string;
  status: "running" | "succeeded" | "failed";
  detail: string;
  timestamp: string;
};

type TokenResponse = {
  token: string;
  serverUrl: string;
  roomName: string;
};

function CallPanel({
  roomName,
  onLeave,
}: {
  roomName: string;
  onLeave: () => void;
}) {
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const [captionsOn, setCaptionsOn] = useState(true);
  const [toolEvents, setToolEvents] = useState<ToolEvent[]>([]);
  const transcriptions = useTranscriptions();
  const captionsEndRef = useRef<HTMLDivElement>(null);

  const onToolMessage = useCallback(
    (msg: { payload: Uint8Array }) => {
      try {
        const text = new TextDecoder().decode(msg.payload);
        const event = JSON.parse(text) as ToolEvent;
        setToolEvents((prev) => {
          const idx = prev.findIndex((item) => item.id === event.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = event;
            return next;
          }
          return [event, ...prev];
        });
      } catch {
        // Ignore malformed data channel messages.
      }
    },
    [],
  );

  useDataChannel("tool_events", onToolMessage);

  useEffect(() => {
    if (captionsOn) {
      captionsEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [transcriptions.length, captionsOn]);

  const toggleMute = async () => {
    await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
  };

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-emerald-600">
              Connected
            </p>
            <h2 className="font-mono text-sm text-zinc-600 dark:text-zinc-400">
              {roomName}
            </h2>
          </div>
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            onClick={toggleMute}
            className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            {isMicrophoneEnabled ? "Mute Mic" : "Unmute Mic"}
          </button>
          <button
            onClick={() => setCaptionsOn((prev) => !prev)}
            className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            {captionsOn ? "Captions: On" : "Captions: Off"}
          </button>
          <button
            onClick={onLeave}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
          >
            Leave Call
          </button>
        </div>

        {captionsOn && (
          <div className="mt-2 h-64 overflow-y-auto rounded-lg bg-zinc-50 p-3 text-sm dark:bg-zinc-950">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Live Captions
            </p>
            {transcriptions.length === 0 ? (
              <p className="text-zinc-400">Start speaking to see captions…</p>
            ) : (
              <div className="flex flex-col gap-2">
                {transcriptions.map((t) => {
                  const isCaller =
                    t.participantInfo.identity === localParticipant.identity;
                  return (
                    <div key={`${t.participantInfo.identity}-${t.streamInfo.id}`}>
                      <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                        {isCaller ? "You" : "Agent"}:{" "}
                      </span>
                      <span className="text-zinc-600 dark:text-zinc-400">
                        {t.text}
                      </span>
                    </div>
                  );
                })}
                <div ref={captionsEndRef} />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Live Tool Activity
        </h2>
        {toolEvents.length === 0 ? (
          <p className="text-sm text-zinc-400">
            Try asking: &ldquo;Check available slots for tomorrow.&rdquo;
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {toolEvents.map((ev) => (
              <li
                key={ev.id}
                className="rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-medium">{ev.tool}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      ev.status === "succeeded"
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                        : ev.status === "failed"
                          ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                          : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                    }`}
                  >
                    {ev.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {ev.detail}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function Home() {
  const [session, setSession] = useState<TokenResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const joinCall = async () => {
    setLoading(true);
    setError(null);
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

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-6 px-6 py-12">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">
          AI Appointment-Booking Voice Agent
        </h1>
      </header>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {!session ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
            Click below to join a browser voice call and test live speech,
            interruptions, captions, and the <code>ping_slots</code> blocking
            tool.
          </p>
          <button
            onClick={joinCall}
            disabled={loading}
            className="rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {loading ? "Connecting…" : "Join Call"}
          </button>
        </div>
      ) : (
        <LiveKitRoom
          token={session.token}
          serverUrl={session.serverUrl}
          connect={true}
          audio={true}
          video={false}
          onDisconnected={() => setSession(null)}
        >
          <RoomAudioRenderer />
          <CallPanel
            roomName={session.roomName}
            onLeave={() => setSession(null)}
          />
        </LiveKitRoom>
      )}
    </main>
  );
}
