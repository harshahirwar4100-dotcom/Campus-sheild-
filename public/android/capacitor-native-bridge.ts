/**
 * Optional Native Capacitor Bridge for SmartAttend Student APK.
 * Install these plugins locally before importing this file:
 *   npm i @capacitor/core @capacitor/device @capacitor/geolocation @capacitor/network @capacitor/status-bar
 *
 * Keeps automatic fallbacks to browser APIs so the same codebase works on both Web and Android APK.
 */

export async function getHardwareDeviceId(): Promise<string> {
  try {
    const { Device } = await import('@capacitor/device');
    const id = await Device.getId();
    if (id.identifier) return `AND-${id.identifier.slice(0, 16).toUpperCase()}`;
  } catch {
    // Web fallback
  }
  const existing = window.localStorage.getItem('sa-device-id');
  if (existing) return existing;
  const generated = `WEB-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  window.localStorage.setItem('sa-device-id', generated);
  return generated;
}

export async function getNativeOnlineStatus(): Promise<boolean> {
  try {
    const { Network } = await import('@capacitor/network');
    const status = await Network.getStatus();
    return status.connected;
  } catch {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  }
}

export async function getNativeGpsPosition(): Promise<{
  latitude: number;
  longitude: number;
  accuracy: number;
  isMocked: boolean;
}> {
  try {
    const { Geolocation } = await import('@capacitor/geolocation');
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 12000,
    });
    const mocked = Boolean((pos as unknown as { mock?: boolean }).mock);
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      isMocked: mocked,
    };
  } catch {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            isMocked: pos.coords.accuracy <= 1.0,
          }),
        reject,
        { enableHighAccuracy: true, timeout: 12000 },
      );
    });
  }
}

export async function applyNativeStatusBar(darkMode: boolean): Promise<void> {
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: darkMode ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: darkMode ? '#0F172A' : '#F6F7FB' });
  } catch {
    // Web preview safely ignores
  }
}
