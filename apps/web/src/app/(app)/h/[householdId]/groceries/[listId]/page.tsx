import { ShoppingListScreen } from '@/features/groceries';

export default async function ShoppingListPage({
  params,
}: {
  params: Promise<{ householdId: string; listId: string }>;
}) {
  const { householdId, listId } = await params;
  return <ShoppingListScreen householdId={householdId} listId={listId} />;
}
