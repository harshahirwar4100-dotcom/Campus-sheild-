// Persistent device binding, multi-student device flagging, and admin-approved change requests.
import type { DeviceBindingRecord, DeviceChangeRequest } from '../types';

const DEVICE_ID_KEY = 'sa-device-id-v1';
const BINDINGS_KEY = 'sa-device-bindings-v1';
const REQUESTS_KEY = 'sa-device-requests-v1';

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'DEV-SERVER';
  let existing = window.localStorage.getItem(DEVICE_ID_KEY);
  if (!existing) {
    const rand = crypto.getRandomValues(new Uint8Array(6));
    const hex = Array.from(rand)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    existing = `DEV-${hex}`;
    window.localStorage.setItem(DEVICE_ID_KEY, existing);
  }
  return existing;
}

export function getPlatformLabel(): string {
  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Mac/i.test(ua)) return 'macOS Web';
  if (/Windows/i.test(ua)) return 'Windows Web';
  return 'Web Browser';
}

export function loadDeviceBindings(): DeviceBindingRecord[] {
  try {
    const raw = window.localStorage.getItem(BINDINGS_KEY);
    return raw ? (JSON.parse(raw) as DeviceBindingRecord[]) : [];
  } catch {
    return [];
  }
}

function saveDeviceBindings(rows: DeviceBindingRecord[]): void {
  window.localStorage.setItem(BINDINGS_KEY, JSON.stringify(rows));
}

export function loadDeviceChangeRequests(): DeviceChangeRequest[] {
  try {
    const raw = window.localStorage.getItem(REQUESTS_KEY);
    return raw ? (JSON.parse(raw) as DeviceChangeRequest[]) : [];
  } catch {
    return [];
  }
}

function saveDeviceChangeRequests(rows: DeviceChangeRequest[]): void {
  window.localStorage.setItem(REQUESTS_KEY, JSON.stringify(rows));
}

export interface DeviceCheckResult {
  deviceId: string;
  isNewBinding: boolean;
  mismatch: boolean;
  boundDeviceId: string;
  sharedAcrossStudents: boolean;
  otherStudentNames: string[];
}

export function bindOrCheckDevice(params: {
  userUid: string;
  studentId: string;
  studentName: string;
}): DeviceCheckResult {
  const deviceId = getOrCreateDeviceId();
  const bindings = loadDeviceBindings();

  const userBinding = bindings.find((b) => b.userUid === params.userUid && b.approved);
  const sharedOthers = bindings.filter(
    (b) => b.deviceId === deviceId && b.userUid !== params.userUid,
  );

  if (!userBinding) {
    const created: DeviceBindingRecord = {
      bindingId: `${params.userUid}_${deviceId}`,
      deviceId,
      userUid: params.userUid,
      studentId: params.studentId || 'STU',
      studentName: params.studentName,
      platform: getPlatformLabel(),
      boundAtIso: new Date().toISOString(),
      flaggedShared: sharedOthers.length > 0,
      approved: true,
    };
    const next = [...bindings.map((b) => (b.deviceId === deviceId ? { ...b, flaggedShared: true } : b)), created];
    saveDeviceBindings(next);
    return {
      deviceId,
      isNewBinding: true,
      mismatch: false,
      boundDeviceId: deviceId,
      sharedAcrossStudents: sharedOthers.length > 0,
      otherStudentNames: sharedOthers.map((o) => o.studentName),
    };
  }

  const mismatch = userBinding.deviceId !== deviceId;
  if (sharedOthers.length > 0 && !userBinding.flaggedShared) {
    saveDeviceBindings(
      bindings.map((b) => (b.deviceId === deviceId ? { ...b, flaggedShared: true } : b)),
    );
  }

  return {
    deviceId,
    isNewBinding: false,
    mismatch,
    boundDeviceId: userBinding.deviceId,
    sharedAcrossStudents: sharedOthers.length > 0,
    otherStudentNames: sharedOthers.map((o) => o.studentName),
  };
}

export function submitDeviceChangeRequest(params: {
  userUid: string;
  studentName: string;
  oldDeviceId: string;
  reason: string;
}): DeviceChangeRequest {
  const reqs = loadDeviceChangeRequests();
  const item: DeviceChangeRequest = {
    requestId: `dcr_${Date.now()}`,
    userUid: params.userUid,
    studentName: params.studentName,
    oldDeviceId: params.oldDeviceId,
    newDeviceId: getOrCreateDeviceId(),
    reason: params.reason.trim(),
    status: 'pending',
    requestedAtIso: new Date().toISOString(),
  };
  saveDeviceChangeRequests([item, ...reqs]);
  return item;
}

export function resolveDeviceChangeRequest(
  requestId: string,
  approved: boolean,
  adminName: string,
): void {
  const reqs = loadDeviceChangeRequests();
  const target = reqs.find((r) => r.requestId === requestId);
  if (!target) return;

  saveDeviceChangeRequests(
    reqs.map((r) =>
      r.requestId === requestId
        ? { ...r, status: approved ? 'approved' : 'rejected', resolvedByName: adminName }
        : r,
    ),
  );

  if (approved) {
    const bindings = loadDeviceBindings().map((b) =>
      b.userUid === target.userUid
        ? {
            ...b,
            deviceId: target.newDeviceId,
            boundAtIso: new Date().toISOString(),
            approved: true,
          }
        : b,
    );
    saveDeviceBindings(bindings);
  }
}
