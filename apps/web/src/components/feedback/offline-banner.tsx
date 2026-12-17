'use client';

import { useOnlineStatus } from '@/hooks/use-online-status';
import { t } from '@/lib/i18n/t';

export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <div
      role="status"
      className="border-b border-warning/40 bg-warning/15 px-4 py-2 text-center text-sm text-foreground"
    >
      {t('offline.banner')}
    </div>
  );
}
