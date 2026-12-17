import { Suspense } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { LoginScreen } from '@/features/auth';

export default function LoginPage() {
  return (
    <AppShell>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <LoginScreen />
      </Suspense>
    </AppShell>
  );
}
