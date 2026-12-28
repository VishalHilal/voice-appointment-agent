import { NextResponse } from "next/server";

import { recordAuditLog } from "@/lib/audit";
import { attachSessionCookie, hashPassword, type SessionUser } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(request: Request) {
  const limited = checkRateLimit(request, {
    keyPrefix: "auth_signup",
    limit: 10,
    windowMs: 10 * 60 * 1000,
  });
  if (limited) return limited;

  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  let body: { name?: string; email?: string; phone?: string; password?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const name = (body.name ?? "").trim();
  const email = (body.email ?? "").trim().toLowerCase();
  const phone = (body.phone ?? "").replace(/\D/g, "");
  const password = body.password ?? "";

  if (!name || !email || !email.includes("@")) {
    return NextResponse.json({ error: "Valid name and email are required." }, { status: 400 });
  }
  if (phone.length < 5 || phone.length > 15) {
    return NextResponse.json(
      { error: "Phone number must be between 5 and 15 digits." },
      { status: 400 },
    );
  }
  if (password.length < 6) {
    return NextResponse.json(
      { error: "Password must be at least 6 characters." },
      { status: 400 },
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const existing = await client.query<{ id: string }>(
      "SELECT id FROM users WHERE email = $1 LIMIT 1",
      [email],
    );
    if (existing.rows.length > 0) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    }

    const callerRes = await client.query<{ id: string }>(
      `INSERT INTO callers (id, name, phone)
       VALUES ($1, $2, $3)
       ON CONFLICT (phone) DO UPDATE SET name = EXCLUDED.name, updated_at = now()
       RETURNING id`,
      [crypto.randomUUID(), name, phone],
    );
    const callerId = callerRes.rows[0].id;
    const userId = crypto.randomUUID();
    const passwordHash = hashPassword(password);

    await client.query(
      `INSERT INTO users (id, email, password_hash, name, phone, role, caller_id)
       VALUES ($1, $2, $3, $4, $5, 'CALLER', $6)`,
      [userId, email, passwordHash, name, phone, callerId],
    );

    await client.query("COMMIT");

    const user: SessionUser = {
      id: userId,
      email,
      name,
      phone,
      role: "CALLER",
      callerId,
    };
    const res = NextResponse.json({ user }, { status: 201 });
    attachSessionCookie(res, user);
    await recordAuditLog({
      request,
      actorUserId: user.id,
      actorEmail: user.email,
      action: "USER_SIGNUP",
      resourceType: "user",
      resourceId: user.id,
    });
    return res;
  } catch (err) {
    await client.query("ROLLBACK");
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create account." },
      { status: 500 },
    );
  } finally {
    client.release();
  }
}
