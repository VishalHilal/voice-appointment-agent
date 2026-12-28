"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";

import type { SessionUser } from "@/lib/auth";
import { CalendarIcon, ClockIcon, MicIcon, ToolsIcon } from "@/components/Icons";

export const cardClass =
  "rounded-xl border border-line bg-white shadow-[0_1px_2px_rgb(15,23,42,0.05)]";

// Remembered between page changes so the sidebar does not flash on navigation.
let cachedUser: SessionUser | null = null;

const pages: Record<string, [string, string]> = {
  "/": ["Voice Desk", "Manage your visit by talking to the clinic assistant"],
  "/appointments": ["Appointments", "Book, move or cancel a visit"],
  "/history": ["Call History", "Summaries and transcripts of past calls"],
  "/admin": ["Admin Portal", "Clinic slots and account activity"],
};

const icons: Record<string, typeof MicIcon> = {
  "/": MicIcon,
  "/appointments": CalendarIcon,
  "/history": ClockIcon,
  "/admin": ToolsIcon,
};

export function AppShell({
  children,
  hideMobileHeader = false,
  user: propUser,
}: {
  children: ReactNode;
  hideMobileHeader?: boolean;
  user?: SessionUser | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [fetchedUser, setFetchedUser] = useState<SessionUser | null>(cachedUser);
  const [authLoaded, setAuthLoaded] = useState(
    propUser !== undefined || cachedUser !== null,
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const user = propUser !== undefined ? propUser : fetchedUser;

  useEffect(() => {
    if (propUser !== undefined) return;
    let active = true;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user?: SessionUser | null }) => {
        if (active) {
          cachedUser = data.user ?? null;
          setFetchedUser(cachedUser);
          setAuthLoaded(true);
        }
      })
      .catch(() => {
        if (active) setAuthLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [pathname, propUser]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    cachedUser = null;
    setFetchedUser(null);
    setMobileMenuOpen(false);
    router.push("/login");
    router.refresh();
  };

  const navItems = [
    { href: "/", label: "Voice Desk" },
    { href: "/appointments", label: "Appointments" },
    { href: "/history", label: "Call History" },
    ...(user?.role === "ADMIN" ? [{ href: "/admin", label: "Admin Portal" }] : []),
  ];

  // Unauthenticated pages (/login, /signup) get a clean centered layout without sidebar.
  if (!authLoaded || !user) {
    return (
      <div className="relative isolate min-h-screen overflow-hidden px-4 py-8 sm:px-6">
        <header className="mx-auto mb-6 flex max-w-md items-center justify-center gap-3">
          <Image
            src="/logo.svg"
            alt="Clinic Voice Desk logo"
            width={44}
            height={44}
            priority
            className="h-11 w-11 shrink-0"
          />
          <div>
            <h1 className="text-xl font-bold tracking-tight">Clinic Voice Desk</h1>
            <p className="text-xs text-muted">
              AI voice agent for clinic appointments
            </p>
          </div>
        </header>
        <main className="mx-auto w-full max-w-4xl">{children}</main>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-line bg-white p-4 lg:flex">
        <div className="flex flex-col gap-6">
          <Link href="/" className="flex items-center gap-3 px-1">
            <Image
              src="/logo.svg"
              alt="Clinic Voice Desk logo"
              width={40}
              height={40}
              priority
              className="h-10 w-10 shrink-0"
            />
            <div>
              <h1 className="text-base font-bold leading-tight tracking-tight">
                Clinic Voice Desk
              </h1>
              <p className="text-[11px] text-muted">AI Appointment Desk</p>
            </div>
          </Link>

          <nav aria-label="Sidebar" className="flex flex-col gap-1">
            {navItems.map((item) => {
              const active = pathname === item.href;
              const NavIcon = icons[item.href];
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition duration-150 active:scale-[0.98] ${
                    active
                      ? "bg-brand-soft text-brand-dark before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-brand"
                      : "text-muted hover:bg-slate-100 hover:text-ink"
                  }`}
                >
                  <NavIcon className="h-[18px] w-[18px] transition-transform group-hover:scale-110" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="rounded-xl border border-line bg-slate-50/80 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-brand-dark border border-line">
              {user.role}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted">{user.email}</p>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 w-full rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-muted hover:text-foreground"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar & Drawer */}
      <header
        className={`${
          hideMobileHeader ? "hidden lg:hidden" : "flex lg:hidden"
        } items-center justify-between border-b border-line bg-white/90 px-4 py-3 backdrop-blur`}
      >
        <Link href="/" className="flex items-center gap-2.5">
          <Image
            src="/logo.svg"
            alt="Clinic Voice Desk logo"
            width={32}
            height={32}
            priority
            className="h-8 w-8 shrink-0"
          />
          <span className="text-base font-bold tracking-tight">
            Clinic Voice Desk
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold"
        >
          {mobileMenuOpen ? "Close" : "Menu"}
        </button>
      </header>

      {mobileMenuOpen && (
        <div className="border-b border-line bg-white px-4 py-3 lg:hidden">
          <nav className="flex flex-col gap-1">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                    active ? "bg-brand text-white" : "text-muted hover:bg-slate-100"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs">
            <span className="font-medium">
              {user.name} ({user.role})
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-line px-2.5 py-1 font-semibold text-muted"
            >
              Sign out
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="min-w-0 flex-1">
        <div className="border-b border-line bg-white px-4 py-4 sm:px-8">
          <h2 className="text-xl font-bold tracking-tight">{pages[pathname]?.[0]}</h2>
          <p className="text-sm text-muted">{pages[pathname]?.[1]}</p>
        </div>
        <main key={pathname} className="w-full max-w-[1280px] animate-enter px-4 py-6 sm:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
