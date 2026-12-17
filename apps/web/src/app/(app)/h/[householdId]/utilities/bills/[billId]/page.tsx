import { BillDetailScreen } from '@/features/utilities';

export default async function UtilityBillPage({
  params,
}: {
  params: Promise<{ householdId: string; billId: string }>;
}) {
  const { householdId, billId } = await params;
  return <BillDetailScreen householdId={householdId} billId={billId} />;
}
