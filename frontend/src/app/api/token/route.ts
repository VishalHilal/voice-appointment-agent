import { AccessToken } from "livekit-server-sdk";
import { NextResponse } from "next/server";

import { getPool } from "@/lib/db";

export async function POST() {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const serverUrl = process.env.LIVEKIT_URL;

  if (!apiKey || !apiSecret || !serverUrl) {
    return NextResponse.json(
      { error: "Missing LIVEKIT_URL, LIVEKIT_API_KEY, or LIVEKIT_API_SECRET on server." },
      { status: 500 },
    );
  }

  const roomName = `appt-${crypto.randomUUID().slice(0, 8)}`;
  const participantIdentity = `caller-${crypto.randomUUID().slice(0, 6)}`;

  const pool = getPool();
  if (pool) {
    try {
      await pool.query(
        `INSERT INTO calls (id, room_name, status)
         VALUES ($1, $2, 'active')
         ON CONFLICT (room_name) DO NOTHING`,
        [crypto.randomUUID(), roomName],
      );
    } catch (err) {
      console.warn("Could not pre-insert calls row:", err);
    }
  }

  const token = new AccessToken(apiKey, apiSecret, {
    identity: participantIdentity,
    name: "Caller",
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
