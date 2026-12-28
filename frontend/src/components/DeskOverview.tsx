"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { cardClass } from "@/components/AppShell";

type Visit = {
  slot_id: string;
  status?: string;
  starts_at: string;
  provider_name: string;
};

const format = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

async function getJson(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}

function List({ title, items, empty }: { title: string; items: Visit[] | null; empty: string }) {
  return (
    <section className={`${cardClass} p-5`}>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-semibold">{title}</h3>
        <Link href="/appointments" className="text-sm font-semibold text-brand-dark hover:underline">
          Manage
        </Link>
      </div>
      {!items?.length ? (
        <p className="py-2 text-sm text-muted">{items ? empty : "Loading…"}</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.slice(0, 4).map((v) => (
            <li key={v.slot_id} className="flex justify-between gap-3 py-2.5 text-sm">
              <span className="font-medium tabular-nums">{format(v.starts_at)}</span>
              <span className="text-muted">{v.provider_name}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DeskOverview() {
  const [upcoming, setUpcoming] = useState<Visit[] | null>(null);
  const [open, setOpen] = useState<Visit[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getJson("/api/appointments")
      .then((d: { appointments: Visit[] }) => {
        const now = Date.now();
        setUpcoming(
          d.appointments
            .filter((a) => a.status === "booked" && Date.parse(a.starts_at) > now)
            .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)),
        );
      })
      .catch(() => setFailed(true));
    getJson("/api/slots")
      .then((d: { slots: Visit[] }) => setOpen(d.slots))
      .catch(() => setFailed(true));
  }, []);

  if (failed) {
    return (
      <p role="alert" className={`${cardClass} p-5 text-sm text-red-700`}>
        Could not load your visits. Refresh the page to try again.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <List title="Your upcoming visits" items={upcoming} empty="Nothing booked yet." />
      <List title="Next open times" items={open} empty="No open times to show." />
    </div>
  );
}
