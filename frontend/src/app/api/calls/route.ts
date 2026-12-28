import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { getPool } from "@/lib/db";

type CallHistoryRow = {
  id: string;
  room_name: string;
  status: string;
  started_at: string;
  ended_at: string | null;
  summary: string | null;
  preferences: Record<string, unknown> | null;
  transcript: Array<{ role: string; text: string }> | null;
  estimated_cost_usd: string | null;
  caller_name: string | null;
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
    const res = wantAll
      ? await pool.query<CallHistoryRow>(
          `SELECT c.id, c.room_name, c.status, c.started_at, c.ended_at,
                  c.summary, c.preferences, c.transcript, c.estimated_cost_usd,
                  cr.name AS caller_name
           FROM calls c
           LEFT JOIN callers cr ON cr.id = c.caller_id
           ORDER BY c.started_at DESC
           LIMIT 50`,
        )
      : await pool.query<CallHistoryRow>(
          `SELECT c.id, c.room_name, c.status, c.started_at, c.ended_at,
                  c.summary, c.preferences, c.transcript, c.estimated_cost_usd,
                  cr.name AS caller_name
           FROM calls c
           LEFT JOIN callers cr ON cr.id = c.caller_id
           WHERE c.user_id = $1
              OR ($2::uuid IS NOT NULL AND c.caller_id = $2::uuid)
           ORDER BY c.started_at DESC
           LIMIT 50`,
          [auth.user.id, auth.user.callerId],
        );

    return NextResponse.json({
      calls: res.rows.map((r) => ({
        id: r.id,
        roomName: r.room_name,
        status: r.status,
        startedAt: r.started_at,
        endedAt: r.ended_at,
        summary: r.summary,
        preferences: r.preferences ?? {},
        transcript: r.transcript ?? [],
        estimatedCostUsd: r.estimated_cost_usd ? Number(r.estimated_cost_usd) : null,
        callerName: r.caller_name,
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch call history." },
      { status: 500 },
    );
  }
}
