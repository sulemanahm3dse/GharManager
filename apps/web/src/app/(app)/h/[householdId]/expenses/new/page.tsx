import { AddExpenseScreen } from '@/features/expenses';

export default async function NewExpensePage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return <AddExpenseScreen householdId={householdId} />;
}
