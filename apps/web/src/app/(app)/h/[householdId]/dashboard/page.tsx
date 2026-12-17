import { DashboardScreen } from '@/features/dashboard';

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return <DashboardScreen householdId={householdId} />;
}
