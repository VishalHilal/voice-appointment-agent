"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  useDataChannel,
  useLocalParticipant,
  useMultibandTrackVolume,
  useTranscriptions,
  useVoiceAssistant,
} from "@livekit/components-react";

import { cardClass } from "@/components/AppShell";
import {
  BotIcon,
  ChatIcon,
  CheckIcon,
  CrossIcon,
  HangUpIcon,
  MicIcon,
  MicOffIcon,
  SpinnerIcon,
  ToolsIcon,
  UserIcon,
  WaveIcon,
} from "@/components/Icons";

export type ToolEvent = {
  id: string;
  tool: string;
  status: "running" | "succeeded" | "failed";
  detail: string;
  timestamp: string;
};

const BAR_COUNT = 56;

const statusStyles = {
  running: { dot: "bg-amber-500", pill: "bg-amber-100 text-amber-800", Icon: SpinnerIcon },
  succeeded: { dot: "bg-emerald-600", pill: "bg-emerald-100 text-emerald-800", Icon: CheckIcon },
  failed: { dot: "bg-red-600", pill: "bg-red-100 text-red-700", Icon: CrossIcon },
};

const agentStateLabels: Record<string, string> = {
  connecting: "Connecting",
  initializing: "Starting agent",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Agent speaking",
  disconnected: "Agent offline",
};

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/** Bars follow the agent's real audio level and rest low when it is silent. */
function Waveform() {
  const { audioTrack } = useVoiceAssistant();
  const volumes = useMultibandTrackVolume(audioTrack, {
    bands: 14,
    updateInterval: 60,
  });

  return (
    <div aria-hidden="true" className="flex h-10 w-full shrink-0 items-center justify-center gap-0.5 overflow-hidden sm:h-16 sm:gap-[5px] lg:h-28">
      {Array.from({ length: BAR_COUNT }, (_, i) => {
        const envelope = Math.sin((Math.PI * (i + 1)) / (BAR_COUNT + 1));
        const ripple = 0.45 + 0.55 * Math.abs(Math.sin(i * 1.3));
        const level = volumes[i % 14] ?? 0;
        const height = 6 + envelope * ripple * (16 + level * 90);
        return (
          <span
            key={i}
            className="min-w-0 max-w-1 flex-1 rounded-full bg-brand transition-[height] duration-75"
            style={{ height, opacity: 0.2 + envelope * 0.8 }}
          />
        );
      })}
    </div>
  );
}

export function CallPanel({
  roomName,
  onLeave,
}: {
  roomName: string;
  onLeave: () => void;
}) {
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const { state } = useVoiceAssistant();
  const [captionsOn, setCaptionsOn] = useState(true);
  const [toolEvents, setToolEvents] = useState<ToolEvent[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const transcriptions = useTranscriptions();
  const captionsRef = useRef<HTMLDivElement>(null);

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

  // Scroll only the captions box, never the whole page.
  useEffect(() => {
    const box = captionsRef.current;
    if (captionsOn && box) box.scrollTop = box.scrollHeight;
  }, [transcriptions, captionsOn]);

  const toggleMute = async () => {
    await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[1.68fr_1fr] lg:gap-4">
      <section className={`${cardClass} flex h-[calc(100dvh-1.25rem)] min-h-[30rem] min-w-0 flex-col gap-2 overflow-hidden p-3 sm:h-auto sm:min-h-0 sm:gap-4 sm:p-5`}>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1 pt-0.5 sm:gap-3 sm:px-2 sm:pt-1">
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="h-3 w-3 rounded-full bg-emerald-500 motion-safe:animate-pulse sm:h-4 sm:w-4" />
            <h2 className="text-base font-semibold tabular-nums sm:text-lg">
              Live Call · {formatDuration(elapsedSeconds)}
            </h2>
          </div>
          <span className="hidden font-mono text-base sm:inline sm:border-l sm:border-line sm:pl-8">
            {roomName}
          </span>
          <span
            role="status"
            className="flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800 sm:gap-2 sm:px-4 sm:py-2 sm:text-sm"
          >
            <WaveIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            {agentStateLabels[state] ?? "Connected"}
          </span>
        </div>

        <Waveform />

        {captionsOn && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line p-3 sm:flex-none sm:p-4">
            <h3 className="mb-2 flex shrink-0 items-center gap-2 text-sm font-semibold sm:mb-3 sm:gap-3 sm:text-base">
              <ChatIcon className="h-5 w-5 text-brand sm:h-7 sm:w-7" />
              Live Captions
            </h3>
            <div ref={captionsRef} aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain sm:h-[min(50dvh,18rem)] sm:flex-none sm:gap-3">
              {transcriptions.length === 0 ? (
                <p className="text-sm text-muted">
                  Listening… you can interrupt the agent at any time.
                </p>
              ) : (
                transcriptions.map((t) => {
                  const isCaller =
                    t.participantInfo.identity === localParticipant.identity;
                  const Avatar = isCaller ? UserIcon : BotIcon;
                  return (
                    <div
                      key={`${t.participantInfo.identity}-${t.streamInfo.id}`}
                      className={`flex animate-enter items-center gap-2 sm:gap-3 ${isCaller ? "flex-row-reverse" : ""}`}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-dark sm:h-12 sm:w-12">
                        <Avatar className="h-5 w-5 sm:h-6 sm:w-6" />
                      </span>
                      <div
                        className={`min-w-0 max-w-[80%] break-words rounded-2xl px-3 py-2 sm:px-4 sm:py-2.5 ${isCaller ? "bg-brand-soft" : "bg-slate-100"}`}
                      >
                        <p className="text-xs font-semibold text-brand-dark">
                          {isCaller ? "You" : "Agent"}
                        </p>
                        <p className="text-[15px] leading-6">{t.text}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        <div className="mt-auto grid shrink-0 grid-cols-2 items-center gap-2 pt-1 sm:flex sm:justify-between sm:gap-3 sm:px-2 sm:pt-0">
          <button
            type="button"
            onClick={toggleMute}
            className="flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-slate-300 px-3 text-sm font-semibold transition duration-150 hover:border-brand hover:bg-brand-soft active:scale-[0.97] sm:gap-3 sm:px-7 sm:text-base"
          >
            {isMicrophoneEnabled ? <MicIcon className="h-5 w-5" /> : <MicOffIcon className="h-5 w-5 text-red-600" />}
            {isMicrophoneEnabled ? "Mute Mic" : "Unmute Mic"}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={captionsOn}
            onClick={() => setCaptionsOn((prev) => !prev)}
            className="flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full px-1 text-sm font-semibold transition-colors hover:bg-slate-100 sm:gap-3 sm:px-3 sm:text-base"
          >
            Captions: {captionsOn ? "On" : "Off"}
            <span className={`flex h-8 w-14 shrink-0 rounded-full p-1 transition-colors ${captionsOn ? "bg-brand" : "bg-slate-300"}`}>
              <span className={`h-6 w-6 rounded-full bg-white transition-transform ${captionsOn ? "translate-x-6" : ""}`} />
            </span>
          </button>

          <button
            type="button"
            onClick={onLeave}
            className="col-span-2 flex h-12 items-center justify-center gap-3 rounded-full bg-red-600 px-8 font-semibold text-white transition duration-150 hover:bg-red-700 hover:shadow-lg hover:shadow-red-600/25 active:scale-[0.97] sm:col-span-1"
          >
            <HangUpIcon className="h-6 w-6" />
            Leave Call
          </button>
        </div>
      </section>

      <section className={`${cardClass} min-w-0 p-3 sm:p-6`}>
        <div className="mb-3 flex items-center justify-between gap-3 sm:mb-6">
          <h2 className="flex items-center gap-3 text-lg font-semibold">
            <ToolsIcon className="h-7 w-7 text-muted" />
            Live Tool Activity
          </h2>
          <span className="text-muted">
            {toolEvents.length} call{toolEvents.length === 1 ? "" : "s"}
          </span>
        </div>

        {toolEvents.length === 0 ? (
          <p className="text-sm leading-6 text-muted">
            Tool calls (identity verification, slot lookup, booking,
            reschedule, cancel) will appear here in real time.
          </p>
        ) : (
          <ul className="max-h-[34rem] overflow-y-auto">
            {toolEvents.map((ev, index) => {
              const style = statusStyles[ev.status] ?? statusStyles.running;
              return (
                <li key={ev.id} className="relative animate-enter pb-7 pl-8 last:pb-1 sm:pl-10">
                  {index < toolEvents.length - 1 && (
                    <span className="absolute left-[7px] top-5 h-full w-0.5 bg-line" />
                  )}
                  <span className={`absolute left-0 top-2.5 h-4 w-4 rounded-full ${style.dot}`} />
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-lg bg-slate-100 px-3 py-1.5 font-mono text-sm font-medium">
                      {ev.tool}
                    </span>
                    <span className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${style.pill}`}>
                      <style.Icon className={`h-4 w-4 ${ev.status === "running" ? "motion-safe:animate-spin" : ""}`} />
                      {ev.status}
                    </span>
                  </div>
                  <p className="mt-2 break-words text-sm text-muted">{ev.detail}</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
