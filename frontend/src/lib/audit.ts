import { getPool } from "@/lib/db";
import { getClientIp } from "@/lib/rateLimit";

export async function recordAuditLog({
  request,
  actorUserId = null,
  actorEmail = null,
  action,
  resourceType,
  resourceId = null,
  details = {},
}: {
  request: Request;
  actorUserId?: string | null;
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  const pool = getPool();
  if (!pool) return;

  try {
    await pool.query(
      `INSERT INTO audit_logs (
         id, actor_user_id, actor_email, action, resource_type, resource_id, ip_address, details
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
      [
        crypto.randomUUID(),
        actorUserId,
        actorEmail,
        action,
        resourceType,
        resourceId,
        getClientIp(request),
        JSON.stringify(details),
      ],
    );
  } catch (err) {
    console.warn("Failed to record audit log:", err);
  }
}
