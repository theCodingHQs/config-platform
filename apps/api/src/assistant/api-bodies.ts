/**
 * Request bodies the API reads by hand (no input schema of its own), written out so the assistant
 * learns their exact shape and its changes are checked before the person is asked to apply them.
 * They follow what pages-service, visual-service and export-template-service accept.
 */
import { z } from 'zod';
import { AllowedIconNameSchema, ExportTemplateDefinitionSchema, PageDefinitionSchema, VisualInputSchema } from '@config-platform/schema';

export const PageCreateBodySchema = z.object({
  name: z.string().min(1),
  /** The page's address, e.g. /machines */
  route: z.string().min(1),
  /** The page's content; a blank page with a heading when left out. Its id may be any text (the server sets it). */
  draft: PageDefinitionSchema.optional(),
  folderId: z.string().nullable().optional(),
  width: z.enum(['theme', 'full']).optional(),
  icon: AllowedIconNameSchema.optional(),
});

export const PageUpdateBodySchema = z.object({
  name: z.string().min(1).optional(),
  route: z.string().min(1).optional(),
  draft: PageDefinitionSchema.optional(),
  /** The version read with the page; the change is refused if someone saved it since */
  expectedVersion: z.number().int().optional(),
});

/** A visual's change: the whole visual plus the version it was read at (the server refuses it without) */
export const VisualUpdateBodySchema = VisualInputSchema.extend({
  expectedVersion: z.number({ required_error: 'Required: the version you read with GET /visuals/:id' }).int(),
});

export const ExportTemplateCreateBodySchema = z.object({
  name: z.string().min(1),
  entityId: z.string().min(1),
  draft: ExportTemplateDefinitionSchema.optional(),
});

export const ExportTemplateUpdateBodySchema = z.object({
  name: z.string().min(1).optional(),
  draft: ExportTemplateDefinitionSchema.optional(),
});
