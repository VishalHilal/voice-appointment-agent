"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { SessionUser } from "@/lib/auth";

export function NavBar({ hideOnMobile = false }: { hideOnMobile?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user?: SessionUser | null }) => {
        if (active) {
          setUser(data.user ?? null);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/login");
    router.refresh();
  };

  const navLinks = [
    { href: "/", label: "Voice Desk" },
    { href: "/appointments", label: "Appointments" },
    { href: "/history", label: "History" },
    ...(user?.role === "ADMIN" ? [{ href: "/admin", label: "Admin" }] : []),
  ];

  return (
    <nav
      aria-label="Primary"
      className={`${
        hideOnMobile ? "hidden sm:flex" : "flex"
      } mx-auto w-full max-w-[1060px] flex-wrap items-center justify-between gap-2 px-4 pt-3 text-sm sm:px-6`}
    >
      <div className="flex items-center gap-1 rounded-full border border-line bg-white/80 p-1 backdrop-blur">
        {navLinks.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                active
                  ? "bg-brand text-white"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>

      {loaded && (
        <div className="flex items-center gap-2">
          {user ? (
            <>
              <span className="rounded-full border border-line bg-white/80 px-3 py-1 text-xs font-medium">
                {user.name}{" "}
                <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-brand-dark">
                  {user.role}
                </span>
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-muted hover:text-foreground"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark"
              >
                Sign up
              </Link>
            </>
          )}
        </div>
      )}
    </nav>
  );
}
