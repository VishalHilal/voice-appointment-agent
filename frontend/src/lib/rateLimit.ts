import { NextResponse } from "next/server";

type Bucket = {
  timestamps: number[];
};

declare global {
  var __rateLimitStore: Map<string, Bucket> | undefined;
}

function getStore(): Map<string, Bucket> {
  if (!global.__rateLimitStore) {
    global.__rateLimitStore = new Map<string, Bucket>();
  }
  return global.__rateLimitStore;
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function checkRateLimit(
  request: Request,
  {
    keyPrefix,
    limit,
    windowMs,
  }: {
    keyPrefix: string;
    limit: number;
    windowMs: number;
  },
): NextResponse | null {
  const ip = getClientIp(request);
  const key = `${keyPrefix}:${ip}`;
  const now = Date.now();
  const cutoff = now - windowMs;

  const store = getStore();
  const bucket = store.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return NextResponse.json(
      { error: "Too many requests. Please try again shortly." },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfterSec),
          "X-RateLimit-Limit": String(limit),
          "X-RateLimit-Remaining": "0",
        },
      },
    );
  }

  bucket.timestamps.push(now);
  store.set(key, bucket);
  return null;
}
