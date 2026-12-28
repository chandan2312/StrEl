/**
 * Immutable security & admin audit log (`audit_logs` collection).
 */
import mongoose from 'mongoose';

const AuditLogSchema = new mongoose.Schema(
  {
    actor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    actor_email: { type: String, default: 'system', trim: true },
    action: { type: String, required: true, index: true, trim: true },
    target_type: { type: String, default: '', trim: true },
    target_id: { type: String, default: '', trim: true },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    ip: { type: String, default: '' },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'audit_logs',
    strict: true,
  },
);

AuditLogSchema.index({ createdAt: -1 });

export const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', AuditLogSchema);
