import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import { getPool } from "@/lib/db";

type AuditRow = {
  id: string;
  actor_email: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  ip_address: string | null;
  details: Record<string, unknown>;
  created_at: string;
};

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  try {
    const res = await pool.query<AuditRow>(
      `SELECT id, actor_email, action, resource_type, resource_id, ip_address, details, created_at
       FROM audit_logs
       ORDER BY created_at DESC
       LIMIT 100`,
    );
    return NextResponse.json({ logs: res.rows });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch audit logs." },
      { status: 500 },
    );
  }
}
