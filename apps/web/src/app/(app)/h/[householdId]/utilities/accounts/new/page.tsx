import { NewAccountScreen } from '@/features/utilities';

export default async function NewUtilityAccountPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return <NewAccountScreen householdId={householdId} />;
}
