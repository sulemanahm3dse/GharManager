import { CalendarScreen } from '@/features/calendar';

export default async function CalendarPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return <CalendarScreen householdId={householdId} />;
}
