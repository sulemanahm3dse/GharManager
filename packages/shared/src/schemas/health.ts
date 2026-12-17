import { z } from 'zod';

export const HealthLiveSchema = z.object({
  status: z.literal('ok'),
});

export type HealthLive = z.infer<typeof HealthLiveSchema>;

export const HealthReadySchema = z.object({
  status: z.enum(['ok', 'degraded']),
  checks: z.object({
    database: z.enum(['up', 'down']),
    storage: z.enum(['up', 'down']),
  }),
});

export type HealthReady = z.infer<typeof HealthReadySchema>;

export const PublicConfigSchema = z.object({
  features: z.object({
    email: z.boolean(),
    push: z.boolean(),
    ocr: z.boolean(),
  }),
  defaults: z.object({
    currency: z.literal('PKR'),
    timezone: z.literal('Asia/Karachi'),
  }),
});

export type PublicConfig = z.infer<typeof PublicConfigSchema>;
