import { useEffect, useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  queueCheckin,
  getPendingCount,
  getPendingCheckins,
  removePendingCheckin,
  markCheckinFailed,
  PendingCheckin,
} from '../lib/offlineDb';
import { api } from '../lib/api';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return isOnline;
}

export function useOfflineSync() {
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();

  const refreshCount = useCallback(async () => {
    setPendingCount(await getPendingCount());
  }, []);

  // Attempt to flush the offline queue manually (also called when we go online)
  const syncNow = useCallback(async () => {
    if (syncing) return;
    const pending = await getPendingCheckins();
    if (pending.length === 0) return;

    setSyncing(true);
    for (const checkin of pending) {
      try {
        const formData = buildFormData(checkin);
        await api.post('/checkins', formData);
        await removePendingCheckin(checkin.id);
      } catch (err) {
        await markCheckinFailed(checkin.id, String(err));
      }
    }
    setSyncing(false);
    await refreshCount();
    queryClient.invalidateQueries({ queryKey: ['checkins'] });
  }, [syncing, queryClient, refreshCount]);

  // When we come back online, attempt sync
  useEffect(() => {
    if (isOnline) syncNow();
  }, [isOnline, syncNow]);

  // Listen for service worker sync success messages
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'CHECKIN_SYNC_SUCCESS') {
        refreshCount();
        queryClient.invalidateQueries({ queryKey: ['checkins'] });
      }
    };
    navigator.serviceWorker?.addEventListener('message', handler);
    return () => navigator.serviceWorker?.removeEventListener('message', handler);
  }, [queryClient, refreshCount]);

  useEffect(() => { refreshCount(); }, [refreshCount]);

  return { pendingCount, syncing, isOnline, syncNow, refreshCount };
}

// Submit a check-in — automatically queues offline if no connectivity
export async function submitCheckin(data: {
  siteId: string;
  checkinDate: string;
  notes?: string;
  photos: Array<{ file: File; lat?: number; lng?: number; takenAt?: string }>;
}): Promise<{ queued: boolean; checkinId?: string }> {
  const id = crypto.randomUUID();

  if (!navigator.onLine) {
    await queueCheckin({
      id,
      siteId: data.siteId,
      checkinDate: data.checkinDate,
      notes: data.notes,
      photos: data.photos,
      createdAt: new Date().toISOString(),
    });
    // Register background sync if available
    if ('serviceWorker' in navigator && 'SyncManager' in window) {
      const reg = await navigator.serviceWorker.ready;
      await reg.sync.register('checkin-upload');
    }
    return { queued: true };
  }

  const formData = buildFormData({ id, siteId: data.siteId, checkinDate: data.checkinDate, notes: data.notes, photos: data.photos, createdAt: new Date().toISOString(), attemptCount: 0 });
  const res = await api.post<{ checkinId: string }>('/checkins', formData);
  return { queued: false, checkinId: res.checkinId };
}

function buildFormData(checkin: PendingCheckin): FormData {
  const fd = new FormData();
  fd.append('siteId', checkin.siteId);
  fd.append('checkinDate', checkin.checkinDate);
  if (checkin.notes) fd.append('notes', checkin.notes);
  const meta: Array<{ lat?: number; lng?: number; takenAt?: string }> = [];
  checkin.photos.forEach((p, i) => {
    fd.append('photos', p.file, `photo-${i}.jpg`);
    meta.push({ lat: p.lat, lng: p.lng, takenAt: p.takenAt });
  });
  fd.append('photoMeta', JSON.stringify(meta));
  return fd;
}
