import { MapPin } from 'lucide-react';

interface GeofenceMapEditorProps {
  lat: number;
  lng: number;
  radiusMeters: number;
  onChangeRadius: (radius: number) => void;
  onUseMyGps: () => void;
}

export function GeofenceMapEditor({
  lat,
  lng,
  radiusMeters,
  onChangeRadius,
  onUseMyGps,
}: GeofenceMapEditorProps) {
  const safeRadius = Math.max(50, Math.min(1000, radiusMeters));
  const circlePx = Math.round(28 + ((safeRadius - 50) / 950) * 86);
  const delta = 0.004;
  const osmUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${lng - delta}%2C${lat - delta}%2C${lng + delta}%2C${lat + delta}&layer=mapnik&marker=${lat}%2C${lng}`;

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200/80 p-3.5 dark:border-slate-800">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] dark:text-white">
          <MapPin className="h-3.5 w-3.5 text-[#4F46E5]" />
          Live Campus Geofence ({safeRadius} m)
        </span>
        <button
          type="button"
          onClick={onUseMyGps}
          className="text-xs font-semibold text-[#4F46E5] hover:underline dark:text-indigo-300"
        >
          Pin My GPS
        </button>
      </div>

      <div className="relative h-44 w-full overflow-hidden rounded-2xl bg-slate-100 dark:bg-slate-800">
        <iframe
          title="Campus geofence preview"
          src={osmUrl}
          className="h-full w-full border-0 opacity-90 grayscale-[15%]"
          loading="lazy"
        />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div
            style={{ width: circlePx, height: circlePx }}
            className="rounded-full border-2 border-[#4F46E5] bg-[#4F46E5]/20 shadow-[0_0_0_2px_rgba(255,255,255,0.5)] transition-all duration-150"
          />
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Draw Campus Radius</span>
          <span className="font-mono font-semibold text-[#0F172A] dark:text-white">
            {safeRadius} meters (default 200 m)
          </span>
        </div>
        <input
          type="range"
          min={50}
          max={1000}
          step={10}
          value={safeRadius}
          onChange={(e) => onChangeRadius(Number(e.target.value))}
          className="w-full accent-[#4F46E5]"
        />
      </div>
    </div>
  );
}
