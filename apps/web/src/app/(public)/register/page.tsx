import { Suspense } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { RegisterScreen } from '@/features/auth';

export default function RegisterPage() {
  return (
    <AppShell>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <RegisterScreen />
      </Suspense>
    </AppShell>
  );
}
