import { AppShell } from '@/components/layout/app-shell';
import { InviteLandingScreen } from '@/features/members';

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <AppShell>
      <InviteLandingScreen token={token} />
    </AppShell>
  );
}
