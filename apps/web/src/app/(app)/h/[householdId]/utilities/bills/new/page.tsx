import { Suspense } from 'react';
import { NewBillScreen } from '@/features/utilities';

export default async function NewUtilityBillPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <NewBillScreen householdId={householdId} />
    </Suspense>
  );
}
