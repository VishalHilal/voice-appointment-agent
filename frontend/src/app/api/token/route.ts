import { AccessToken } from "livekit-server-sdk";
import { NextResponse } from "next/server";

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

  const roomName = `appt-poc-${crypto.randomUUID().slice(0, 8)}`;
  const participantIdentity = `caller-${crypto.randomUUID().slice(0, 6)}`;

  const token = new AccessToken(apiKey, apiSecret, {
    identity: participantIdentity,
    name: "Caller",
    ttl: "15m",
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
