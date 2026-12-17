import { AppShell } from '@/components/layout/app-shell';
import { ProfileScreen } from '@/features/profile';

export default function ProfilePage() {
  return (
    <AppShell authenticated>
      <ProfileScreen />
    </AppShell>
  );
}
