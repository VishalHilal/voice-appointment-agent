import { NextResponse } from "next/server";

import { recordAuditLog } from "@/lib/audit";
import {
  attachSessionCookie,
  type SessionUser,
  type UserRole,
  verifyPassword,
} from "@/lib/auth";
import { getPool } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";

type UserRow = {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  phone: string | null;
  role: UserRole;
  caller_id: string | null;
};

export async function POST(request: Request) {
  const limited = checkRateLimit(request, {
    keyPrefix: "auth_login",
    limit: 15,
    windowMs: 10 * 60 * 1000,
  });
  if (limited) return limited;

  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  let body: { email?: string; password?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  const result = await pool.query<UserRow>(
    `SELECT id, email, password_hash, name, phone, role, caller_id
     FROM users
     WHERE email = $1
     LIMIT 1`,
    [email],
  );

  if (result.rows.length === 0) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const row = result.rows[0];
  if (!verifyPassword(password, row.password_hash)) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const user: SessionUser = {
    id: row.id,
    email: row.email,
    name: row.name,
    phone: row.phone,
    role: row.role,
    callerId: row.caller_id,
  };
  const res = NextResponse.json({ user });
  attachSessionCookie(res, user);
  await recordAuditLog({
    request,
    actorUserId: user.id,
    actorEmail: user.email,
    action: "USER_LOGIN",
    resourceType: "user",
    resourceId: user.id,
    details: { role: user.role },
  });
  return res;
}
