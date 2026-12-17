import { MaintenanceScreen } from '@/features/maintenance';

export default async function MaintenancePage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return <MaintenanceScreen householdId={householdId} />;
}
