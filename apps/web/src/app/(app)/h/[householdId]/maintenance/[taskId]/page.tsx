import { MaintenanceTaskScreen } from '@/features/maintenance';

export default async function MaintenanceTaskPage({
  params,
}: {
  params: Promise<{ householdId: string; taskId: string }>;
}) {
  const { householdId, taskId } = await params;
  return <MaintenanceTaskScreen householdId={householdId} taskId={taskId} />;
}
