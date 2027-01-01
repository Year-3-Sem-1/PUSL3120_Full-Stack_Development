import { z } from 'zod';
import { objectIdSchema } from './cart.js';

const percentageAllocationSchema = z.strictObject({
  customerId: objectIdSchema,
  percentage: z.number().min(0).max(100),
});

const fixedAmountAllocationSchema = z.strictObject({
  customerId: objectIdSchema,
  assignedAmountLkr: z.number().int().min(0),
});

export const startCheckoutSchema = z.discriminatedUnion('splitMode', [
  z.strictObject({
    splitMode: z.literal('percentage'),
    allocations: z.array(percentageAllocationSchema).min(1),
  }),
  z.strictObject({
    splitMode: z.literal('fixed-amount'),
    allocations: z.array(fixedAmountAllocationSchema).min(1),
  }),
  z.strictObject({
    splitMode: z.literal('free-queue'),
    participantCustomerIds: z.array(objectIdSchema).min(1).optional(),
    turnDurationSeconds: z.number().int().min(10).max(120).optional(),
  }),
]);

export const queueTurnSchema = z.strictObject({
  amountLkr: z.number().int().min(0),
});

export const restartQueueSchema = z.strictObject({
  hostAmountLkr: z.number().int().min(0).default(0),
  participantCustomerIds: z.array(objectIdSchema).min(1).optional(),
});

export type StartCheckoutInput = z.infer<typeof startCheckoutSchema>;
export type RestartQueueInput = z.infer<typeof restartQueueSchema>;
