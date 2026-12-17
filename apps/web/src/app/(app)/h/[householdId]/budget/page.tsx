import { BudgetScreen } from '@/features/budgets';

export default async function BudgetPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return <BudgetScreen householdId={householdId} />;
}
