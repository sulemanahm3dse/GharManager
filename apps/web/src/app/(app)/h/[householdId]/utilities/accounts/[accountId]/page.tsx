import { AccountDetailScreen } from '@/features/utilities';

export default async function UtilityAccountPage({
  params,
}: {
  params: Promise<{ householdId: string; accountId: string }>;
}) {
  const { householdId, accountId } = await params;
  return <AccountDetailScreen householdId={householdId} accountId={accountId} />;
}
