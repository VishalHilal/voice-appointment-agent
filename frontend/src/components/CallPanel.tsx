"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  useDataChannel,
  useLocalParticipant,
  useTranscriptions,
} from "@livekit/components-react";

export type ToolEvent = {
  id: string;
  tool: string;
  status: "running" | "succeeded" | "failed";
  detail: string;
  timestamp: string;
};

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function CallPanel({
  roomName,
  onLeave,
}: {
  roomName: string;
  onLeave: () => void;
}) {
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const [captionsOn, setCaptionsOn] = useState(true);
  const [toolEvents, setToolEvents] = useState<ToolEvent[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const transcriptions = useTranscriptions();
  const captionsEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const onToolMessage = useCallback((msg: { payload: Uint8Array }) => {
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
      // Ignore malformed data channel payloads.
    }
  }, []);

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
              Live Call · {formatDuration(elapsedSeconds)}
            </p>
            <h2 className="font-mono text-sm text-zinc-600 dark:text-zinc-400">
              {roomName}
            </h2>
          </div>
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
        </div>

        <div className="flex flex-wrap gap-3 pt-1">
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
          <div className="mt-1 h-72 overflow-y-auto rounded-lg bg-zinc-50 p-3 text-sm dark:bg-zinc-950">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Live Captions
            </p>
            {transcriptions.length === 0 ? (
              <p className="text-zinc-400">
                Listening… you can interrupt the agent at any time.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {transcriptions.map((t) => {
                  const isCaller =
                    t.participantInfo.identity === localParticipant.identity;
                  return (
                    <div
                      key={`${t.participantInfo.identity}-${t.streamInfo.id}`}
                    >
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">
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
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Live Tool Activity
          </h2>
          <span className="text-xs text-zinc-400">
            {toolEvents.length} call{toolEvents.length === 1 ? "" : "s"}
          </span>
        </div>
        {toolEvents.length === 0 ? (
          <p className="text-sm text-zinc-400">
            Tool calls (identity verification, slot lookup, booking, reschedule,
            cancel) will appear here in real time.
          </p>
        ) : (
          <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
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
