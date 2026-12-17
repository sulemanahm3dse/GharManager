import { GroceriesScreen } from '@/features/groceries';

export default async function GroceriesPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return <GroceriesScreen householdId={householdId} />;
}
