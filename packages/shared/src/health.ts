import { z } from 'zod';

export const serviceStatusSchema = z.enum(['up', 'down']);
export type ServiceStatus = z.infer<typeof serviceStatusSchema>;

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  version: z.string(),
  services: z.object({
    database: serviceStatusSchema,
    redis: serviceStatusSchema,
    engine: serviceStatusSchema,
  }),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
