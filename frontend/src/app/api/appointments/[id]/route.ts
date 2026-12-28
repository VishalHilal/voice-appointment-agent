import { NextResponse } from "next/server";

import { recordAuditLog } from "@/lib/audit";
import { requireAuth } from "@/lib/auth";
import { getPool } from "@/lib/db";

type ExistingAppt = {
  id: string;
  caller_id: string;
  slot_id: string;
  status: string;
  notes: string | null;
};

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  let body: { newSlotId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const newSlotId = (body.newSlotId ?? "").trim();
  if (!newSlotId) {
    return NextResponse.json({ error: "newSlotId is required." }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const apptRes = await client.query<ExistingAppt>(
      "SELECT id, caller_id, slot_id, status, notes FROM appointments WHERE id = $1 LIMIT 1",
      [id],
    );
    if (apptRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
    }

    const appt = apptRes.rows[0];
    if (auth.user.role !== "ADMIN" && appt.caller_id !== auth.user.callerId) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    if (appt.status !== "booked") {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "Only booked appointments can be rescheduled." },
        { status: 400 },
      );
    }
    if (appt.slot_id === newSlotId) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "Appointment is already scheduled for that slot." },
        { status: 400 },
      );
    }

    const slotRes = await client.query<{ id: string }>(
      `SELECT id FROM slots
       WHERE id = $1
         AND is_active = true
         AND starts_at > now()
         AND starts_at <= now() + interval '14 days'
       LIMIT 1`,
      [newSlotId],
    );
    if (slotRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "Target slot not found or outside the 14-day window." },
        { status: 404 },
      );
    }

    await client.query(
      "UPDATE appointments SET status = 'cancelled', updated_at = now() WHERE id = $1",
      [appt.id],
    );

    const newApptId = crypto.randomUUID();
    await client.query(
      `INSERT INTO appointments (id, slot_id, caller_id, status, notes)
       VALUES ($1, $2, $3, 'booked', $4)`,
      [newApptId, newSlotId, appt.caller_id, appt.notes],
    );

    await client.query("COMMIT");
    await recordAuditLog({
      request,
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "APPOINTMENT_RESCHEDULE",
      resourceType: "appointment",
      resourceId: newApptId,
      details: { previousAppointmentId: appt.id, newSlotId },
    });
    return NextResponse.json({ appointmentId: newApptId, status: "booked" });
  } catch (err) {
    await client.query("ROLLBACK");
    const pgCode = (err as { code?: string } | null)?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "That slot is already taken; your existing booking was kept." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reschedule." },
      { status: 500 },
    );
  } finally {
    client.release();
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  try {
    const apptRes = await pool.query<ExistingAppt>(
      "SELECT id, caller_id, slot_id, status, notes FROM appointments WHERE id = $1 LIMIT 1",
      [id],
    );
    if (apptRes.rows.length === 0) {
      return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
    }

    const appt = apptRes.rows[0];
    if (auth.user.role !== "ADMIN" && appt.caller_id !== auth.user.callerId) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    if (appt.status === "cancelled") {
      return NextResponse.json({ error: "Already cancelled." }, { status: 400 });
    }

    await pool.query(
      "UPDATE appointments SET status = 'cancelled', updated_at = now() WHERE id = $1",
      [appt.id],
    );
    await recordAuditLog({
      request,
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "APPOINTMENT_CANCEL",
      resourceType: "appointment",
      resourceId: appt.id,
    });
    return NextResponse.json({ ok: true, status: "cancelled" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to cancel." },
      { status: 500 },
    );
  }
}
