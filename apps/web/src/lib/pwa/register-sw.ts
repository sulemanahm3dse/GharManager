/** Registers the minimal push-capable service worker when supported. */
export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  void navigator.serviceWorker.register('/sw.js').catch(() => {
    /* ignore registration failures in unsupported environments */
  });
}
