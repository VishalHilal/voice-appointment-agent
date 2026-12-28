import { NextResponse } from "next/server";

import { recordAuditLog } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { getPool } from "@/lib/db";

type AdminSlotRow = {
  slot_id: string;
  starts_at: string;
  ends_at: string;
  provider_name: string;
  service_type: string;
  is_active: boolean;
  booked_by: string | null;
};

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  try {
    const res = await pool.query<AdminSlotRow>(
      `SELECT s.id AS slot_id, s.starts_at, s.ends_at,
              s.provider_name, s.service_type, s.is_active,
              c.name AS booked_by
       FROM slots s
       LEFT JOIN appointments a ON a.slot_id = s.id AND a.status = 'booked'
       LEFT JOIN callers c ON c.id = a.caller_id
       WHERE s.starts_at >= now() - interval '1 day'
       ORDER BY s.starts_at ASC
       LIMIT 120`,
    );
    return NextResponse.json({ slots: res.rows });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load slots." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  let body: {
    startsAt?: string;
    durationMinutes?: number;
    providerName?: string;
    serviceType?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const startsAt = body.startsAt ? new Date(body.startsAt) : null;
  if (!startsAt || Number.isNaN(startsAt.getTime())) {
    return NextResponse.json({ error: "Valid startsAt timestamp is required." }, { status: 400 });
  }

  const durationMinutes = Math.min(Math.max(Number(body.durationMinutes ?? 30), 10), 180);
  const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
  const providerName = (body.providerName ?? "").trim() || "Dr. Mehta";
  const serviceType = (body.serviceType ?? "").trim() || "General Consultation";
  const slotId = crypto.randomUUID();

  try {
    await pool.query(
      `INSERT INTO slots (id, starts_at, ends_at, provider_name, service_type, is_active)
       VALUES ($1, $2, $3, $4, $5, true)`,
      [slotId, startsAt.toISOString(), endsAt.toISOString(), providerName, serviceType],
    );
    await recordAuditLog({
      request,
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "SLOT_CREATE",
      resourceType: "slot",
      resourceId: slotId,
      details: { startsAt: startsAt.toISOString(), providerName, serviceType },
    });
    return NextResponse.json({ slotId }, { status: 201 });
  } catch (err) {
    const pgCode = (err as { code?: string } | null)?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "A slot already exists at that exact start time." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create slot." },
      { status: 500 },
    );
  }
}
