import { NextResponse } from "next/server";

import { getPool } from "@/lib/db";

type SlotRow = {
  slot_id: string;
  starts_at: string;
  ends_at: string;
  provider_name: string;
  service_type: string;
};

export async function GET() {
  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  try {
    const res = await pool.query<SlotRow>(
      `SELECT s.id AS slot_id, s.starts_at, s.ends_at, s.provider_name, s.service_type
       FROM slots s
       WHERE s.is_active = true
         AND s.starts_at >= now()
         AND s.starts_at <= now() + interval '14 days'
         AND NOT EXISTS (
           SELECT 1 FROM appointments a
           WHERE a.slot_id = s.id AND a.status = 'booked'
         )
       ORDER BY s.starts_at ASC
       LIMIT 60`,
    );
    return NextResponse.json({ slots: res.rows });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch slots." },
      { status: 500 },
    );
  }
}
