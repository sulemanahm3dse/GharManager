import { routes } from '@/config/routes';
import { type NotificationDto } from '../api/notifications';

/** Deep-link from inbox entity fields when household + entity ids are present. */
export function notificationHref(n: NotificationDto): string | null {
  if (!n.householdId || !n.entityId || !n.entityType) return null;
  const t = n.entityType.toLowerCase();
  const id = n.entityId;
  const h = n.householdId;

  if (t === 'expense') return routes.expense(h, id);
  if (t === 'utility_bill' || t === 'utilitybill') return routes.utilityBill(h, id);
  if (t === 'budget') return routes.budget(h);
  if (t === 'recurring_occurrence' || t === 'recurring_expense') return routes.recurring(h);
  if (t === 'utility_account' || t === 'meter_reading') return routes.utilityAccount(h, id);
  if (t === 'utility_payment') return routes.utilities(h);
  return routes.dashboard(h);
}
