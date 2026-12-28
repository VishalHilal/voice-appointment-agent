import { NextResponse } from "next/server";

import { getSessionUser } from "@/lib/auth";
import { getPool } from "@/lib/db";

type CallRow = {
  id: string;
  room_name: string;
  caller_id: string | null;
  user_id: string | null;
  caller_name: string | null;
  status: string;
  started_at: string;
  ended_at: string | null;
  summary: string | null;
  preferences: Record<string, unknown> | null;
  estimated_cost_usd: string | null;
};

type AppointmentRow = {
  appointment_id: string;
  slot_id: string;
  status: string;
  starts_at: string;
  ends_at: string;
  provider_name: string;
  service_type: string;
  notes: string | null;
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ roomName: string }> },
) {
  const { roomName } = await context.params;
  const pool = getPool();
  if (!pool) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured on the server." },
      { status: 503 },
    );
  }

  try {
    const callRes = await pool.query<CallRow>(
      `SELECT c.id, c.room_name, c.caller_id, c.user_id, cr.name AS caller_name,
              c.status, c.started_at, c.ended_at, c.summary,
              c.preferences, c.estimated_cost_usd
       FROM calls c
       LEFT JOIN callers cr ON cr.id = c.caller_id
       WHERE c.room_name = $1
       LIMIT 1`,
      [roomName],
    );

    if (callRes.rows.length === 0) {
      return NextResponse.json(
        { error: "Call record not found." },
        { status: 404 },
      );
    }

    const call = callRes.rows[0];
    if (call.user_id) {
      const sessionUser = await getSessionUser();
      if (!sessionUser) {
        return NextResponse.json({ error: "Authentication required." }, { status: 401 });
      }
      if (sessionUser.role !== "ADMIN" && sessionUser.id !== call.user_id) {
        return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      }
    }
    let appointments: AppointmentRow[] = [];

    if (call.caller_id) {
      const apptRes = await pool.query<AppointmentRow>(
        `SELECT a.id AS appointment_id, a.slot_id, a.status,
                s.starts_at, s.ends_at, s.provider_name, s.service_type, a.notes
         FROM appointments a
         JOIN slots s ON s.id = a.slot_id
         WHERE a.caller_id = $1 AND a.status = 'booked'
         ORDER BY s.starts_at ASC`,
        [call.caller_id],
      );
      appointments = apptRes.rows;
    }

    return NextResponse.json({
      call: {
        roomName: call.room_name,
        callerName: call.caller_name,
        status: call.status,
        startedAt: call.started_at,
        endedAt: call.ended_at,
        summary: call.summary,
        preferences: call.preferences ?? {},
        estimatedCostUsd: call.estimated_cost_usd
          ? Number(call.estimated_cost_usd)
          : null,
      },
      appointments,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "Failed to load call summary.",
        detail: err instanceof Error ? err.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}
