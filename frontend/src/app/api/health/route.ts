import { NextResponse } from "next/server";

import { getPool } from "@/lib/db";

export async function GET() {
  const pool = getPool();
  if (!pool) {
    return NextResponse.json(
      { status: "degraded", db: "missing_database_url" },
      { status: 503 },
    );
  }

  try {
    await pool.query("SELECT 1");
    return NextResponse.json({ status: "ok", db: "connected" });
  } catch (err) {
    return NextResponse.json(
      {
        status: "error",
        db: "unreachable",
        detail: err instanceof Error ? err.message : "Database check failed",
      },
      { status: 503 },
    );
  }
}
