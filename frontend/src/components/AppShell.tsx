import Image from "next/image";
import type { ReactNode } from "react";

import { NavBar } from "@/components/NavBar";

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

export function AppShell({
  children,
  hideMobileHeader = false,
}: {
  children: ReactNode;
  hideMobileHeader?: boolean;
}) {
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

      <NavBar hideOnMobile={hideMobileHeader} />

      <header
        className={`${
          hideMobileHeader ? "hidden sm:flex" : "flex"
        } flex-row items-center justify-center gap-2.5 px-4 py-3 text-left sm:gap-5 sm:px-6 sm:pb-8 sm:pt-10`}
      >
        <Image
          src="/logo.svg"
          alt="Clinic Voice Desk logo"
          width={56}
          height={56}
          priority
          className="h-8 w-8 shrink-0 sm:h-14 sm:w-14"
        />
        <div className="sm:border-l-2 sm:border-[#8b99b0] sm:pl-5">
          <h1 className="text-balance text-base font-bold leading-6 tracking-tight sm:text-2xl lg:text-[28px] lg:leading-9">
            Clinic Voice Desk
          </h1>
          <p className="mt-1 hidden text-pretty text-sm text-muted sm:block sm:text-base">
            AI voice agent for booking, viewing, rescheduling, and cancelling clinic appointments.
          </p>
        </div>
      </header>

      <main className={`mx-auto w-full max-w-[1150px] px-3 sm:px-6 2xl:max-w-[1280px] ${hideMobileHeader ? "pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pt-0 sm:pb-[max(2.5rem,env(safe-area-inset-bottom))]" : "pb-[max(2.5rem,env(safe-area-inset-bottom))]"}`}>
        {children}
      </main>
    </div>
  );
}

export const cardClass =
  "rounded-2xl border border-line bg-white shadow-[0_8px_30px_-12px_rgba(30,64,110,0.16)]";
