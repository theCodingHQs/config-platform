/**
 * One-time export download links, in the database: the download may reach another app server than
 * the one that made the link. Only a hash of each token is stored.
 */
import crypto from 'node:crypto';
import { pool } from '../../db/pool.js';
import type { TenantRole } from '../../auth/auth-types.js';

export interface DownloadTokenPayload {
  token: string;
  tenantId: string;
  userId: string;
  userEmail: string;
  userRole: TenantRole;
  params: {
    templateId?: string;
    entityId: string;
    format: 'xlsx' | 'csv' | 'pdf';
    filters?: any;
    parameters?: any;
  };
  expiresAt: number;
}

const hashOf = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export class DownloadTokenStore {
  async createToken(params: {
    tenantId: string;
    userId: string;
    userEmail: string;
    userRole: TenantRole;
    templateId?: string;
    entityId: string;
    format: 'xlsx' | 'csv' | 'pdf';
    filters?: any;
    parameters?: any;
    ttlSeconds?: number;
  }): Promise<{ token: string; expiresIn: number }> {
    await pool.query(`DELETE FROM public.export_download WHERE expires_at < NOW()`);
    const token = crypto.randomBytes(32).toString('hex');
    const ttlSeconds = params.ttlSeconds ?? 60;
    const expiresAt = Date.now() + ttlSeconds * 1000;

    const payload: Omit<DownloadTokenPayload, 'token'> = {
      tenantId: params.tenantId,
      userId: params.userId,
      userEmail: params.userEmail,
      userRole: params.userRole,
      params: {
        templateId: params.templateId,
        entityId: params.entityId,
        format: params.format,
        filters: params.filters,
        parameters: params.parameters,
      },
      expiresAt,
    };

    await pool.query(`INSERT INTO public.export_download (token_hash, tenant_id, payload, expires_at) VALUES ($1, $2, $3, $4)`, [
      hashOf(token),
      params.tenantId,
      JSON.stringify(payload),
      new Date(expiresAt),
    ]);
    return { token, expiresIn: ttlSeconds };
  }

  /**
   * Consumes a token. Returns the payload and deletes the token immediately (single-use).
   * Returns null if token does not exist or has expired.
   */
  async consumeToken(token: string): Promise<DownloadTokenPayload | null> {
    const res = await pool.query<{ payload: Omit<DownloadTokenPayload, 'token'> }>(
      `DELETE FROM public.export_download WHERE token_hash = $1 RETURNING payload`,
      [hashOf(token)]
    );
    const payload = res.rows[0]?.payload;
    if (!payload || Date.now() > payload.expiresAt) return null;
    return { token, ...payload };
  }
}

export const downloadTokenStore = new DownloadTokenStore();
