export interface GeoCheckResult {
  latitude: number;
  longitude: number;
  distanceMeters: number;
  withinRadius: boolean;
  accuracyMeters: number;
  mockLocationFlag: boolean;
  mockReasons: string[];
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

const LAST_GEO_KEY = 'sa-last-geo-sample';

export function detectMockLocation(coords: {
  latitude: number;
  longitude: number;
  accuracy: number;
  speed?: number | null;
  altitude?: number | null;
}): { mockLocationFlag: boolean; mockReasons: string[] } {
  const reasons: string[] = [];

  // Mock GPS apps often emit unrealistic exact 0 / 1 / 5m rounded accuracy without altitude variation
  if (coords.accuracy === 0 || (coords.accuracy > 0 && coords.accuracy < 1.2)) {
    reasons.push('Unrealistic GPS accuracy (<1.2m)');
  }
  if (coords.speed !== null && coords.speed !== undefined && coords.speed > 55) {
    reasons.push('Impossible travel speed detected');
  }

  try {
    const raw = window.localStorage.getItem(LAST_GEO_KEY);
    if (raw) {
      const prev = JSON.parse(raw) as {
        latitude: number;
        longitude: number;
        ts: number;
      };
      const elapsedSec = Math.max(1, (Date.now() - prev.ts) / 1000);
      const jumpMeters = haversineDistanceMeters(
        prev.latitude,
        prev.longitude,
        coords.latitude,
        coords.longitude,
      );
      // Flag teleportation > 120 m/s (~432 km/h) between consecutive checks
      if (elapsedSec < 120 && jumpMeters / elapsedSec > 120) {
        reasons.push(`Sudden location jump (${jumpMeters}m in ${Math.round(elapsedSec)}s)`);
      }
    }
    window.localStorage.setItem(
      LAST_GEO_KEY,
      JSON.stringify({
        latitude: coords.latitude,
        longitude: coords.longitude,
        ts: Date.now(),
      }),
    );
  } catch {
    // ignore storage errors
  }

  return { mockLocationFlag: reasons.length > 0, mockReasons: reasons };
}

export function requestCurrentLocation(): Promise<{
  latitude: number;
  longitude: number;
  accuracy: number;
  speed?: number | null;
  altitude?: number | null;
}> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 0),
          speed: pos.coords.speed,
          altitude: pos.coords.altitude,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission denied. Enable GPS to verify campus presence.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Location request timed out. Move near a window or retry.'));
        } else {
          reject(new Error('Unable to determine device location.'));
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
    );
  });
}

export async function verifyCampusGeofence(
  campusLat: number,
  campusLng: number,
  radiusMeters: number,
): Promise<GeoCheckResult> {
  const coords = await requestCurrentLocation();
  const distanceMeters = haversineDistanceMeters(
    coords.latitude,
    coords.longitude,
    campusLat,
    campusLng,
  );
  const { mockLocationFlag, mockReasons } = detectMockLocation(coords);
  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    distanceMeters,
    withinRadius: distanceMeters <= radiusMeters,
    accuracyMeters: coords.accuracy,
    mockLocationFlag,
    mockReasons,
  };
}

export function computeRiskScore(params: {
  geofenceVerified: boolean;
  mockLocationFlag: boolean;
  antiSpoofScore: number;
  sharedDevice: boolean;
  deviceMismatch: boolean;
  offlineDelayed?: boolean;
}): { riskScore: number; riskFlags: string[] } {
  let score = 0;
  const flags: string[] = [];
  if (!params.geofenceVerified) {
    score += 35;
    flags.push('Outside geofence');
  }
  if (params.mockLocationFlag) {
    score += 45;
    flags.push('Possible mock GPS');
  }
  if (params.antiSpoofScore < 55) {
    score += 30;
    flags.push('Low texture/depth score');
  }
  if (params.sharedDevice) {
    score += 35;
    flags.push('Device shared by multiple students');
  }
  if (params.deviceMismatch) {
    score += 25;
    flags.push('Unrecognized device');
  }
  if (params.offlineDelayed) {
    score += 15;
    flags.push('Offline delayed sync');
  }
  return { riskScore: Math.min(100, score), riskFlags: flags };
}
