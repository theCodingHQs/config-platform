import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { hasAllRights, permissionService } from './permission-service.js';
import { csrfCheckHook } from '../auth/session-middleware.js';
import { hasMinRole, isValidRole } from '../auth/auth-types.js';
import type { TenantRole } from '../auth/auth-types.js';
import { auditLogService } from '../audit/audit-service.js';

export async function permissionRoutes(fastify: FastifyInstance) {
  // GET /schema/entities/:entityId/permissions - Get entity permissions matrix (builder+)
  fastify.get('/schema/entities/:entityId/permissions', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!hasMinRole(req.session.role, 'builder')) {
      return reply.status(403).send({ statusCode: 403, error: 'Forbidden' });
    }
    const { tenantId } = req.session;
    const { entityId } = req.params as { entityId: string };
    // Owner and admin always have every right, whatever an old saved row says
    return (await permissionService.getEntityPermissions(tenantId, entityId)).filter((p) => !hasAllRights(p.role));
  });

  // PUT /schema/entities/:entityId/permissions/:role - Set entity permission (admin+)
  fastify.put('/schema/entities/:entityId/permissions/:role', {
    preHandler: csrfCheckHook,
  }, async (req: FastifyRequest, reply: FastifyReply) => {
    if (!hasMinRole(req.session.role, 'admin')) {
      return reply.status(403).send({ statusCode: 403, error: 'Forbidden' });
    }
    const { tenantId } = req.session;
    const { entityId, role } = req.params as { entityId: string; role: string };
    if (!isValidRole(role)) {
      return reply.status(400).send({ error: 'Invalid role' });
    }
    if (hasAllRights(role)) {
      return reply.status(400).send({ error: 'Owners and admins always have every right; only builder, editor and viewer can be limited' });
    }
    // A right left out keeps what the role has now (it used to turn into "no")
    const body = ((req.body as Record<string, unknown> | null) ?? {});
    const current = await permissionService.getEntityPermission(tenantId, entityId, role as TenantRole);
    const pick = (key: 'canRead' | 'canCreate' | 'canUpdate' | 'canDelete' | 'canExport') => (typeof body[key] === 'boolean' ? (body[key] as boolean) : current[key]);
    const perm = {
      canRead: pick('canRead'),
      canCreate: pick('canCreate'),
      canUpdate: pick('canUpdate'),
      canDelete: pick('canDelete'),
      canExport: pick('canExport'),
    };
    await permissionService.setEntityPermission(tenantId, entityId, role as TenantRole, perm);

    await auditLogService.log({
      tenantId,
      userId: req.session.userId,
      userEmail: req.session.email,
      action: 'permission.entity.update',
      entityType: 'permission',
      entityId: `${entityId}:${role}`,
      afterState: perm,
    });

    return { success: true };
  });

  // GET /schema/entities/:entityId/fields/permissions - Get all field permissions (builder+)
  fastify.get('/schema/entities/:entityId/fields/permissions', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!hasMinRole(req.session.role, 'builder')) {
      return reply.status(403).send({ statusCode: 403, error: 'Forbidden' });
    }
    const { tenantId } = req.session;
    const { entityId } = req.params as { entityId: string };
    return (await permissionService.getAllFieldPermissions(tenantId, entityId)).filter((p) => !hasAllRights(p.role));
  });

  // PUT /schema/entities/:entityId/fields/:fieldId/permissions/:role - Set field permission (admin+)
  fastify.put('/schema/entities/:entityId/fields/:fieldId/permissions/:role', {
    preHandler: csrfCheckHook,
  }, async (req: FastifyRequest, reply: FastifyReply) => {
    if (!hasMinRole(req.session.role, 'admin')) {
      return reply.status(403).send({ statusCode: 403, error: 'Forbidden' });
    }
    const { tenantId } = req.session;
    const { entityId, fieldId, role } = req.params as { entityId: string; fieldId: string; role: string };
    if (!isValidRole(role)) {
      return reply.status(400).send({ error: 'Invalid role' });
    }
    if (hasAllRights(role)) {
      return reply.status(400).send({ error: 'Owners and admins always see and change every field; only builder, editor and viewer can be limited' });
    }
    // A setting left out keeps what the field has now for this role
    const body = ((req.body as Record<string, unknown> | null) ?? {});
    const current = (await permissionService.getFieldPermissions(tenantId, entityId, role as TenantRole)).get(fieldId) ?? { hidden: false, readOnly: false };
    const perm = {
      hidden: typeof body.hidden === 'boolean' ? body.hidden : current.hidden,
      readOnly: typeof body.readOnly === 'boolean' ? body.readOnly : current.readOnly,
    };
    await permissionService.setFieldPermission(tenantId, entityId, fieldId, role as TenantRole, perm);

    await auditLogService.log({
      tenantId,
      userId: req.session.userId,
      userEmail: req.session.email,
      action: 'permission.field.update',
      entityType: 'permission',
      entityId: `${entityId}:${fieldId}:${role}`,
      afterState: perm,
    });

    return { success: true };
  });
}
