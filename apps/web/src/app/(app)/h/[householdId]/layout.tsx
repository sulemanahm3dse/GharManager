import { AppShell } from '@/components/layout/app-shell';
import { HouseholdProvider } from '@/providers/household-provider';

export default async function HouseholdLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  return (
    <HouseholdProvider householdId={householdId}>
      <AppShell householdId={householdId}>{children}</AppShell>
    </HouseholdProvider>
  );
}
