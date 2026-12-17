import { CatalogScreen } from '@/features/catalog';

export default async function CatalogPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return <CatalogScreen householdId={householdId} />;
}
