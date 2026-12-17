import { UtilitiesScreen } from '@/features/utilities';

export default async function UtilitiesPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return <UtilitiesScreen householdId={householdId} />;
}
