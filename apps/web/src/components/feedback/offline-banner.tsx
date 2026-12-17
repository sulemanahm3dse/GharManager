
'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { useOnlineStatus } from '@/hooks/use-online-status';
import { t } from '@/lib/i18n/t';

export function OfflineBanner() {
  const online = useOnlineStatus();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (online || !mounted) return null;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="
        fixed inset-0 z-[99999]
        flex min-h-dvh items-center justify-center
        overflow-hidden
        bg-background/40
        px-5 py-8
        backdrop-blur-2xl
      "
    >
      {/* Subtle background decoration */}
      <div
        aria-hidden="true"
        className="
          pointer-events-none absolute
          left-1/2 top-1/2
          h-[420px] w-[420px]
          -translate-x-1/2 -translate-y-1/2
          rounded-full
          bg-warning/[0.06]
          blur-[100px]
        "
      />

      {/* Offline card */}
      <div
        className="
          relative w-full max-w-[380px]
          overflow-hidden
          rounded-3xl
          border border-border/70
          bg-card/90
          shadow-2xl shadow-black/[0.08]
          backdrop-blur-2xl
          animate-in fade-in zoom-in-95 duration-300
        "
      >
        {/* Top accent */}
        <div className="h-1 w-full bg-warning/70" />

        <div className="flex flex-col items-center px-7 pb-8 pt-9 text-center sm:px-9">

          {/* Connection icon */}
          <div className="relative mb-6">
            <div className="
              absolute inset-0
              rounded-full
              bg-warning/15
              animate-ping
              [animation-duration:2.5s]
            " />

            <div className="
              relative flex h-[76px] w-[76px]
              items-center justify-center
              rounded-full
              border border-warning/20
              bg-warning/10
              text-warning
            ">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="34"
                height="34"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2 8.82a15 15 0 0 1 20 0" />
                <path d="M5 12.86a10 10 0 0 1 14 0" />
                <path d="M8.5 16.43a5 5 0 0 1 7 0" />
                <path d="M12 20h.01" />
                <path d="m2 2 20 20" />
              </svg>
            </div>
          </div>

          {/* Status */}
          <div className="
            mb-4 inline-flex items-center gap-2
            rounded-full border border-warning/20
            bg-warning/10 px-3 py-1.5
          ">
            <span className="
              h-1.5 w-1.5 rounded-full
              bg-warning
              animate-pulse
            " />

            <span className="
              text-[11px] font-semibold
              uppercase tracking-[0.12em]
              text-warning
            ">
              Connection lost
            </span>
          </div>

          {/* Heading */}
          <h2 className="
            text-2xl font-semibold
            tracking-tight text-foreground
          ">
            You're offline
          </h2>

          {/* Description */}
          <p className="
            mt-3 max-w-[290px]
            text-sm leading-6
            text-muted-foreground
          ">
            {t('offline.banner')}
          </p>

          {/* Divider */}
          <div className="my-6 h-px w-full bg-border/70" />

          {/* Reconnection indicator */}
          <div className="
            flex items-center justify-center gap-2
            text-xs font-medium
            text-muted-foreground
          ">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="animate-spin"
              aria-hidden="true"
            >
              <path d="M20 7v5h-5" />
              <path d="M4 17v-5h5" />
              <path d="M5.64 9A8 8 0 0 1 19 7l1 5" />
              <path d="M4 12l1 5a8 8 0 0 0 13.36-1" />
            </svg>

            Waiting for connection
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
