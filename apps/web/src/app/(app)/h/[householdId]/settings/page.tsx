import { SettingsScreen } from '@/features/households';

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return <SettingsScreen householdId={householdId} />;
}
