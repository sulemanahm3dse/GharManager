import { ExpensesScreen } from '@/features/expenses';

export default async function ExpensesPage({
  params,
  searchParams,
}: {
  params: Promise<{ householdId: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { householdId } = await params;
  const { month } = await searchParams;
  return <ExpensesScreen householdId={householdId} initialMonth={month} />;
}
