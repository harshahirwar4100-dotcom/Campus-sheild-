// AES-GCM encrypted IndexedDB offline attendance scan queue.
// Enforces 24-hour expiry rule, duplicate prevention, original timestamp preservation, and auto-sync retries.
import { decryptForUser, encryptForUser } from './crypto';
import type { LivenessChallenge, VerificationMethod } from '../types';

export interface OfflinePendingScan {
  queueId: string;
  studentUid: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  date: string;
  originalTimestampMs: number;
  timeLabel: string;
  livenessChallenge: LivenessChallenge;
  matchConfidence: number;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  geofenceVerified: boolean;
  deviceId: string;
  riskScore: number;
  riskFlags: string[];
  verificationMethod: VerificationMethod;
  retries: number;
  requiresTeacherApproval: boolean; // true if older than 24h
  lastError?: string;
}

const DB_NAME = 'smartattend_offline_vault';
const DB_VERSION = 1;
const STORE_NAME = 'encrypted_scans';
export const OFFLINE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface StoredEncryptedRecord {
  queueId: string;
  studentUid: string;
  payload: string;
  createdAtMs: number;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'queueId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open IndexedDB vault.'));
  });
}

export async function enqueueOfflineScan(scan: Omit<OfflinePendingScan, 'queueId' | 'retries' | 'requiresTeacherApproval'>): Promise<OfflinePendingScan> {
  const queueId = `${scan.courseId}_${scan.date}_${scan.studentUid}`;
  const full: OfflinePendingScan = {
    ...scan,
    queueId,
    retries: 0,
    requiresTeacherApproval: Date.now() - scan.originalTimestampMs > OFFLINE_MAX_AGE_MS,
  };
  const payload = await encryptForUser(scan.studentUid, JSON.stringify(full));
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const rec: StoredEncryptedRecord = {
      queueId,
      studentUid: scan.studentUid,
      payload,
      createdAtMs: scan.originalTimestampMs,
    };
    store.put(rec);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return full;
}

export async function listOfflineScans(studentUid: string): Promise<OfflinePendingScan[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const db = await openVaultDb();
    const rawRows = await new Promise<StoredEncryptedRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result || []) as StoredEncryptedRecord[]);
      req.onerror = () => reject(req.error);
    });

    const decoded: OfflinePendingScan[] = [];
    for (const row of rawRows) {
      if (row.studentUid !== studentUid) continue;
      try {
        const json = await decryptForUser(studentUid, row.payload);
        if (!json) continue;
        const parsed = JSON.parse(json) as OfflinePendingScan;
        parsed.requiresTeacherApproval = Date.now() - parsed.originalTimestampMs > OFFLINE_MAX_AGE_MS;
        decoded.push(parsed);
      } catch {
        // skip corrupted row
      }
    }
    return decoded.sort((a, b) => a.originalTimestampMs - b.originalTimestampMs);
  } catch {
    return [];
  }
}

export async function removeOfflineScan(queueId: string): Promise<void> {
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(queueId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function syncOfflineQueue(params: {
  studentUid: string;
  submitOne: (scan: OfflinePendingScan) => Promise<void>;
}): Promise<{ synced: number; failed: number; expiredForApproval: number }> {
  const scans = await listOfflineScans(params.studentUid);
  let synced = 0;
  let failed = 0;
  let expiredForApproval = 0;

  for (const scan of scans) {
    if (Date.now() - scan.originalTimestampMs > OFFLINE_MAX_AGE_MS) {
      expiredForApproval++;
      continue;
    }
    try {
      await params.submitOne(scan);
      await removeOfflineScan(scan.queueId);
      synced++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      if (/already marked/i.test(msg)) {
        // Duplicate resolved gracefully: discard queued copy
        await removeOfflineScan(scan.queueId);
        synced++;
      } else {
        failed++;
      }
    }
  }
  return { synced, failed, expiredForApproval };
}
