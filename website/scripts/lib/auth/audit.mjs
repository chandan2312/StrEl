/**
 * Safe fire-and-forget audit logger for auth, role, settings, and catalog actions.
 */
import { AuditLog } from '../models/index.mjs';
import { getClientIp } from './session.mjs';

export async function logAuditEvent({ actor = null, action, targetType = '', targetId = '', details = {}, req = null }) {
  try {
    await AuditLog.create({
      actor_id: actor?._id || actor?.id || null,
      actor_email: actor?.email || 'system',
      action,
      target_type: targetType,
      target_id: String(targetId || ''),
      details,
      ip: req ? getClientIp(req) : '',
    });
  } catch {
    // Never fail user requests due to non-critical audit logging errors
  }
}
