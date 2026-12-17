import { AppShell } from '@/components/layout/app-shell';
import { NotificationsScreen } from '@/features/notifications';

export default function NotificationsPage() {
  return (
    <AppShell authenticated>
      <NotificationsScreen />
    </AppShell>
  );
}
