import { Suspense } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { ResetPasswordScreen } from '@/features/auth';

export default function ResetPasswordPage() {
  return (
    <AppShell>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <ResetPasswordScreen />
      </Suspense>
    </AppShell>
  );
}
