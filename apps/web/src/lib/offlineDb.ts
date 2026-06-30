/**
 * IndexedDB layer for offline check-in queuing.
 * Photos + metadata are stored here when the device is offline.
 * The service worker's Background Sync reads from this store and
 * uploads to the API once connectivity is restored.
 */
import { openDB, DBSchema, IDBPDatabase } from 'idb';

export interface PendingPhoto {
  file: File;
  lat?: number;
  lng?: number;
  takenAt?: string;
}

export interface PendingCheckin {
  id: string;           // client-generated UUID
  siteId: string;
  checkinDate: string;  // ISO string
  notes?: string;
  photos: PendingPhoto[];
  createdAt: string;
  attemptCount: number;
  lastError?: string;
}

interface EverSoilDB extends DBSchema {
  pendingCheckins: {
    key: string;
    value: PendingCheckin;
    indexes: { createdAt: string };
  };
}

let _db: IDBPDatabase<EverSoilDB> | null = null;

async function getDb() {
  if (_db) return _db;
  _db = await openDB<EverSoilDB>('eversoil-offline', 1, {
    upgrade(db) {
      const store = db.createObjectStore('pendingCheckins', { keyPath: 'id' });
      store.createIndex('createdAt', 'createdAt');
    },
  });
  return _db;
}

export async function queueCheckin(checkin: Omit<PendingCheckin, 'attemptCount'>): Promise<void> {
  const db = await getDb();
  await db.put('pendingCheckins', { ...checkin, attemptCount: 0 });
}

export async function getPendingCheckins(): Promise<PendingCheckin[]> {
  const db = await getDb();
  return db.getAllFromIndex('pendingCheckins', 'createdAt');
}

export async function removePendingCheckin(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('pendingCheckins', id);
}

export async function markCheckinFailed(id: string, error: string): Promise<void> {
  const db = await getDb();
  const existing = await db.get('pendingCheckins', id);
  if (existing) {
    await db.put('pendingCheckins', {
      ...existing,
      attemptCount: existing.attemptCount + 1,
      lastError: error,
    });
  }
}

export async function getPendingCount(): Promise<number> {
  const db = await getDb();
  return db.count('pendingCheckins');
}
