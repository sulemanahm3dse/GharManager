import { ReportsScreen } from '@/features/reports';

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ householdId: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { householdId } = await params;
  const { month } = await searchParams;
  return <ReportsScreen householdId={householdId} initialMonth={month} />;
}
