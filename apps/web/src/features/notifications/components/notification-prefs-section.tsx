'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiError, errorText } from '@/lib/api/errors';
import {
  useNotificationPreferences,
  usePushPublicKey,
  useRegisterPushSubscription,
  useUpdateNotificationPreferences,
} from '../api/notifications';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export function NotificationPrefsSection({
  householdId,
  householdName,
  enablePush = false,
}: {
  householdId: string;
  householdName: string;
  enablePush?: boolean;
}) {
  const prefs = useNotificationPreferences(householdId);
  const update = useUpdateNotificationPreferences(householdId);
  const pushKey = usePushPublicKey();
  const registerPush = useRegisterPushSubscription();

  const [pushEnabled, setPushEnabled] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [billLeadDays, setBillLeadDays] = useState(3);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pushMessage, setPushMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!prefs.data) return;
    setPushEnabled(prefs.data.pushEnabled);
    setEmailEnabled(prefs.data.emailEnabled);
    setBillLeadDays(prefs.data.billLeadDays);
  }, [prefs.data]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await update.mutateAsync({ pushEnabled, emailEnabled, billLeadDays });
      setMessage('Preferences saved');
    } catch (err) {
      setError(errorText(err, 'Could not save preferences.'));
    }
  }

  async function onEnableBrowserPush() {
    setPushMessage(null);
    setError(null);
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushMessage('This browser does not support Web Push.');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushMessage('Browser notifications were not allowed.');
        return;
      }
      const { publicKey } = await pushKey.refetch().then((r) => {
        if (!r.data) throw new Error('no key');
        return r.data;
      });
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error('Incomplete subscription');
      }
      await registerPush.mutateAsync({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        userAgent: navigator.userAgent.slice(0, 300),
      });
      if (!pushEnabled) {
        await update.mutateAsync({ pushEnabled: true });
        setPushEnabled(true);
      }
      setPushMessage('Browser push enabled for this device.');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'FEATURE_UNAVAILABLE') {
        setPushMessage('Push is not configured on the server yet.');
        return;
      }
      setPushMessage(errorText(err, 'Could not enable browser push.'));
    }
  }

  if (prefs.isError) {
    return <p className="text-sm text-muted-foreground">Could not load prefs for {householdName}.</p>;
  }
  if (!prefs.data) {
    return <p className="text-sm text-muted-foreground">Loading prefs for {householdName}…</p>;
  }

  return (
    <form className="space-y-4 rounded-md border border-border p-4" onSubmit={onSave}>
      <h3 className="font-medium">{householdName}</h3>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={pushEnabled}
          onChange={(e) => setPushEnabled(e.target.checked)}
        />
        Push notifications
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={emailEnabled}
          onChange={(e) => setEmailEnabled(e.target.checked)}
        />
        Email notifications
      </label>
      <label className="block space-y-2 text-sm">
        <span>Bill reminder lead days (1–14)</span>
        <Input
          type="number"
          min={1}
          max={14}
          value={billLeadDays}
          onChange={(e) => setBillLeadDays(Number(e.target.value) || 3)}
        />
      </label>
      {enablePush ? (
        <div className="space-y-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={registerPush.isPending}
            onClick={() => void onEnableBrowserPush()}
          >
            Enable browser push on this device
          </Button>
          {pushMessage ? <p className="text-sm text-muted-foreground">{pushMessage}</p> : null}
        </div>
      ) : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {message ? <p className="text-sm text-success">{message}</p> : null}
      <Button type="submit" size="sm" disabled={update.isPending}>
        Save
      </Button>
    </form>
  );
}
