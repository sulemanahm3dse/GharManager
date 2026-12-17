import { MembersScreen } from '@/features/members';

export default async function MembersPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return <MembersScreen householdId={householdId} />;
}
