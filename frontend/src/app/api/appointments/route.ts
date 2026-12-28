import { NextResponse } from "next/server";

import { recordAuditLog } from "@/lib/audit";
import { requireAuth } from "@/lib/auth";
import { getPool } from "@/lib/db";

type AppointmentRow = {
  appointment_id: string;
  slot_id: string;
  status: string;
  notes: string | null;
  starts_at: string;
  ends_at: string;
  provider_name: string;
  service_type: string;
  caller_name: string;
};

export async function GET(request: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  const url = new URL(request.url);
  const wantAll = url.searchParams.get("scope") === "all";
  if (wantAll && auth.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    if (wantAll) {
      const res = await pool.query<AppointmentRow>(
        `SELECT a.id AS appointment_id, a.slot_id, a.status, a.notes,
                s.starts_at, s.ends_at, s.provider_name, s.service_type,
                c.name AS caller_name
         FROM appointments a
         JOIN slots s ON s.id = a.slot_id
         JOIN callers c ON c.id = a.caller_id
         ORDER BY s.starts_at ASC
         LIMIT 100`,
      );
      return NextResponse.json({ appointments: res.rows });
    }

    if (!auth.user.callerId) {
      return NextResponse.json({ appointments: [] });
    }

    const res = await pool.query<AppointmentRow>(
      `SELECT a.id AS appointment_id, a.slot_id, a.status, a.notes,
              s.starts_at, s.ends_at, s.provider_name, s.service_type,
              c.name AS caller_name
       FROM appointments a
       JOIN slots s ON s.id = a.slot_id
       JOIN callers c ON c.id = a.caller_id
       WHERE a.caller_id = $1
       ORDER BY s.starts_at ASC`,
      [auth.user.callerId],
    );
    return NextResponse.json({ appointments: res.rows });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load appointments." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  if (!auth.user.callerId) {
    return NextResponse.json(
      { error: "No caller profile linked to this account." },
      { status: 400 },
    );
  }

  let body: { slotId?: string; notes?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const slotId = (body.slotId ?? "").trim();
  const notes = (body.notes ?? "").trim() || null;
  if (!slotId) {
    return NextResponse.json({ error: "slotId is required." }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const slotRes = await client.query<{ id: string }>(
      `SELECT id FROM slots
       WHERE id = $1
         AND is_active = true
         AND starts_at > now()
         AND starts_at <= now() + interval '14 days'
       LIMIT 1`,
      [slotId],
    );
    if (slotRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "Slot not found or outside the 14-day booking window." },
        { status: 404 },
      );
    }

    const apptId = crypto.randomUUID();
    await client.query(
      `INSERT INTO appointments (id, slot_id, caller_id, status, notes)
       VALUES ($1, $2, $3, 'booked', $4)`,
      [apptId, slotId, auth.user.callerId, notes],
    );

    await client.query("COMMIT");
    await recordAuditLog({
      request,
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "APPOINTMENT_BOOK",
      resourceType: "appointment",
      resourceId: apptId,
      details: { slotId },
    });
    return NextResponse.json({ appointmentId: apptId, status: "booked" }, { status: 201 });
  } catch (err) {
    await client.query("ROLLBACK");
    const pgCode = (err as { code?: string } | null)?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "That slot was just booked by someone else.", errorCode: "SLOT_TAKEN" },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to book appointment." },
      { status: 500 },
    );
  } finally {
    client.release();
  }
}
