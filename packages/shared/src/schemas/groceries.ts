import { z } from 'zod';
import { isDateOnly } from '../date/index';
import {
  DateOnlySchema,
  IdSchema,
  NonNegativeMoneyInputSchema,
  NO_CHANGES_MESSAGE,
  hasChanges,
} from './common';

export const SHOPPING_LIST_STATUSES = ['OPEN', 'COMPLETED', 'ARCHIVED'] as const;
export const ShoppingListStatusSchema = z.enum(SHOPPING_LIST_STATUSES);
export type ShoppingListStatus = z.infer<typeof ShoppingListStatusSchema>;

export const MAX_OPEN_SHOPPING_LISTS = 20;
export const MAX_SHOPPING_LIST_ITEMS = 100;

const QuantitySchema = z
  .string()
  .trim()
  .regex(/^\d{1,4}(\.\d{1,3})?$/, 'Invalid quantity')
  .refine((v) => Number(v) > 0 && Number(v) <= 9999.999, {
    message: 'Quantity must be above 0 and at most 9999.999',
  });

const ItemNameSchema = z.string().trim().min(1).max(80);
const UnitSchema = z.string().trim().min(1).max(20);

export const ShoppingListItemInputSchema = z.object({
  name: ItemNameSchema,
  quantity: QuantitySchema.optional().default('1'),
  unit: UnitSchema.optional(),
  estimatedPrice: NonNegativeMoneyInputSchema.optional(),
});
export type ShoppingListItemInput = z.infer<typeof ShoppingListItemInputSchema>;

export const ShoppingListListQuerySchema = z.object({
  status: ShoppingListStatusSchema.optional(),
});
export type ShoppingListListQuery = z.infer<typeof ShoppingListListQuerySchema>;

export const CreateShoppingListSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    plannedFor: DateOnlySchema.optional(),
    items: z.array(ShoppingListItemInputSchema).max(MAX_SHOPPING_LIST_ITEMS).optional(),
    copyFromListId: IdSchema.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.items && v.items.length > MAX_SHOPPING_LIST_ITEMS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['items'],
        message: 'TOO_MANY_ITEMS',
      });
    }
  });
export type CreateShoppingListInput = z.infer<typeof CreateShoppingListSchema>;

export const UpdateShoppingListSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    plannedFor: DateOnlySchema.nullable().optional(),
  })
  .refine((v) => hasChanges(v), { message: NO_CHANGES_MESSAGE });
export type UpdateShoppingListInput = z.infer<typeof UpdateShoppingListSchema>;

export const AddShoppingListItemsSchema = z.object({
  items: z.array(ShoppingListItemInputSchema).min(1).max(MAX_SHOPPING_LIST_ITEMS),
});
export type AddShoppingListItemsInput = z.infer<typeof AddShoppingListItemsSchema>;

export const UpdateShoppingListItemSchema = z
  .object({
    name: ItemNameSchema.optional(),
    quantity: QuantitySchema.optional(),
    unit: UnitSchema.nullable().optional(),
    estimatedPrice: NonNegativeMoneyInputSchema.nullable().optional(),
    isPurchased: z.boolean().optional(),
    actualPrice: NonNegativeMoneyInputSchema.nullable().optional(),
  })
  .refine((v) => hasChanges(v), { message: NO_CHANGES_MESSAGE });
export type UpdateShoppingListItemInput = z.infer<typeof UpdateShoppingListItemSchema>;

export const CompleteShoppingListSchema = z.object({
  totalAmount: NonNegativeMoneyInputSchema.optional(),
  expenseDate: DateOnlySchema.optional(),
  paymentMethodId: IdSchema.optional(),
  paidByMemberId: IdSchema.optional(),
  categoryId: IdSchema.optional(),
  carryOverUnpurchased: z.boolean().optional().default(false),
  confirmDuplicate: z.boolean().optional(),
});
export type CompleteShoppingListInput = z.infer<typeof CompleteShoppingListSchema>;

export const ReopenShoppingListSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});
export type ReopenShoppingListInput = z.infer<typeof ReopenShoppingListSchema>;

export const GrocerySummaryQuerySchema = z
  .object({
    from: DateOnlySchema,
    to: DateOnlySchema,
  })
  .superRefine((v, ctx) => {
    if (isDateOnly(v.from) && isDateOnly(v.to) && v.from > v.to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'to must be on or after from',
      });
    }
  });
export type GrocerySummaryQuery = z.infer<typeof GrocerySummaryQuerySchema>;

export function normalizeItemName(name: string): string {
  return name.trim().toLowerCase();
}
