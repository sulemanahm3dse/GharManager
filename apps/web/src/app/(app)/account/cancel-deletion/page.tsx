import { AppShell } from '@/components/layout/app-shell';
import { CancelDeletionScreen } from '@/features/auth/components/cancel-deletion-screen';

export default function CancelDeletionPage() {
  return (
    <AppShell authenticated>
      <CancelDeletionScreen />
    </AppShell>
  );
}
