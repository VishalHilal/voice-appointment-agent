import { AccessToken } from "livekit-server-sdk";
import { NextResponse } from "next/server";

import { getSessionUser } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(request: Request) {
  const limited = checkRateLimit(request, {
    keyPrefix: "token",
    limit: 10,
    windowMs: 10 * 60 * 1000,
  });
  if (limited) return limited;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const serverUrl = process.env.LIVEKIT_URL;

  if (!apiKey || !apiSecret || !serverUrl) {
    return NextResponse.json(
      { error: "Missing LIVEKIT_URL, LIVEKIT_API_KEY, or LIVEKIT_API_SECRET on server." },
      { status: 500 },
    );
  }

  const user = await getSessionUser();
  const roomName = `appt-${crypto.randomUUID().slice(0, 8)}`;
  const participantIdentity = user
    ? `user-${user.id.slice(0, 8)}`
    : `caller-${crypto.randomUUID().slice(0, 6)}`;

  const pool = getPool();
  if (pool) {
    try {
      await pool.query(
        `INSERT INTO calls (id, room_name, caller_id, user_id, status)
         VALUES ($1, $2, $3, $4, 'active')
         ON CONFLICT (room_name) DO NOTHING`,
        [crypto.randomUUID(), roomName, user?.callerId ?? null, user?.id ?? null],
      );
    } catch (err) {
      console.warn("Could not pre-insert calls row:", err);
    }
  }

  const token = new AccessToken(apiKey, apiSecret, {
    identity: participantIdentity,
    name: user?.name ?? "Caller",
    metadata: user ? JSON.stringify({ userId: user.id, callerId: user.callerId }) : undefined,
    ttl: "30m",
  });

  token.addGrant({
    room: roomName,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return NextResponse.json({
    token: await token.toJwt(),
    serverUrl,
    roomName,
  });
}
