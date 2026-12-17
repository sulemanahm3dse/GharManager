import { RecurringScreen } from '@/features/recurring';

export default async function RecurringPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return <RecurringScreen householdId={householdId} />;
}
