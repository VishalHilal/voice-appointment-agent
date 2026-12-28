import { NextResponse } from "next/server";

import { recordAuditLog } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { getPool } from "@/lib/db";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  let body: { isActive?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (typeof body.isActive !== "boolean") {
    return NextResponse.json({ error: "isActive boolean is required." }, { status: 400 });
  }

  try {
    const res = await pool.query<{ id: string }>(
      "UPDATE slots SET is_active = $1 WHERE id = $2 RETURNING id",
      [body.isActive, id],
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ error: "Slot not found." }, { status: 404 });
    }
    await recordAuditLog({
      request,
      actorUserId: auth.user.id,
      actorEmail: auth.user.email,
      action: "SLOT_TOGGLE",
      resourceType: "slot",
      resourceId: id,
      details: { isActive: body.isActive },
    });
    return NextResponse.json({ ok: true, isActive: body.isActive });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update slot." },
      { status: 500 },
    );
  }
}
