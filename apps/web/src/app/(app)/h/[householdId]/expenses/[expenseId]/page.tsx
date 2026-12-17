import { ExpenseDetailScreen } from '@/features/expenses';

export default async function ExpenseDetailPage({
  params,
}: {
  params: Promise<{ householdId: string; expenseId: string }>;
}) {
  const { householdId, expenseId } = await params;
  return <ExpenseDetailScreen householdId={householdId} expenseId={expenseId} />;
}
