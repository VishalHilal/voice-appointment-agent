import type { ReactNode } from "react";

function Pulse({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 320 100" fill="none" className={className}>
      <path
        d="M0 60h150l12-28 18 66 26-94 18 74 10-18h86"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Plus({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 30 30" fill="currentColor" className={className}>
      <path d="M10 0h10v10h10v10H20v10H10V20H0V10h10z" />
    </svg>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate min-h-screen overflow-hidden">
      {/* Decorative clinic motifs, hidden on small screens */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 hidden text-[#d9eef2] lg:block"
      >
        <Pulse className="absolute left-0 top-12 w-64" />
        <Plus className="absolute left-24 top-8 w-11" />
        <Pulse className="absolute right-24 top-10 w-64" />
        <Plus className="absolute right-10 top-24 w-9" />
        <svg
          viewBox="0 0 100 90"
          fill="none"
          className="absolute right-24 top-9 w-24"
        >
          <path
            d="M50 84C20 62 6 46 6 29 6 16 16 6 28 6c10 0 18 6 22 14C54 12 62 6 72 6c12 0 22 10 22 23 0 17-14 33-44 55Z"
            stroke="currentColor"
            strokeWidth="4"
            fill="#f5f9fd"
          />
          <path d="M43 24h14v14h14v14H57v14H43V52H29V38h14z" fill="currentColor" />
        </svg>
      </div>

      <header className="flex flex-col items-center justify-center gap-3 px-4 pb-5 pt-6 text-center sm:flex-row sm:gap-5 sm:px-6 sm:pb-8 sm:pt-10 sm:text-left">
        <svg
          viewBox="0 0 80 64"
          aria-hidden="true"
          className="h-10 w-14 shrink-0 stroke-brand sm:h-14 sm:w-20"
          strokeWidth="6"
          strokeLinecap="round"
        >
          <path d="M5 27v10M17 19v26M29 10v44M41 4v56M53 16v32M65 21v22M76 28v8" />
        </svg>
        <div className="sm:border-l-2 sm:border-[#8b99b0] sm:pl-5">
          <h1 className="text-balance text-xl font-bold leading-7 tracking-tight sm:text-2xl lg:text-[28px] lg:leading-9">
            AI Appointment-Booking Voice Agent
          </h1>
          <p className="mt-1 text-pretty text-sm text-muted sm:text-base">
            Speak naturally to book, view, reschedule, or cancel appointments.
          </p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1150px] px-3 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 2xl:max-w-[1280px]">
        {children}
      </main>
    </div>
  );
}

export const cardClass =
  "rounded-2xl border border-line bg-white shadow-[0_8px_30px_-12px_rgba(30,64,110,0.16)]";
