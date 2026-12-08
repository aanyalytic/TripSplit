import { useEffect, useState } from 'react';
import { Calendar, MapPin } from 'lucide-react';
import { TripVisualTarget } from '../lib/destinationVisuals';

interface DestinationCorridorVisualProps {
  visualTarget: TripVisualTarget;
  routeCorridorText: string;
}

export function DestinationCorridorVisual({
  visualTarget,
  routeCorridorText,
}: DestinationCorridorVisualProps) {
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setFallbackFailed(false);
  }, [visualTarget.fallbackImageUrl]);

  const exactPhotoLocation = visualTarget.fallbackSceneLocation || visualTarget.exactLocation;

  return (
    <div className="lg:col-span-5 relative min-h-[250px] lg:min-h-full bg-slate-900 overflow-hidden">
      {!fallbackFailed ? (
        <img
          key={visualTarget.fallbackImageUrl}
          src={visualTarget.fallbackImageUrl}
          alt={visualTarget.altText}
          referrerPolicy="no-referrer"
          onError={() => setFallbackFailed(true)}
          className="w-full h-full object-cover transition-opacity duration-300"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-slate-900 via-teal-950 to-slate-800" />
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/40 to-slate-950/15 pointer-events-none" />

      <div className="absolute bottom-4 left-5 right-5 text-white space-y-1">
        <p className="text-[11px] font-medium text-teal-200 flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{visualTarget.eyebrow}</span>
        </p>
        <p className="text-base font-bold text-white truncate">
          {visualTarget.headline}
        </p>
        <p
          className="text-xs text-slate-100 flex items-start gap-1.5 leading-snug"
          title={exactPhotoLocation}
        >
          <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-teal-300" aria-hidden="true" />
          <span className="line-clamp-2">Location: {exactPhotoLocation}</span>
        </p>
        <p className="text-[11px] text-slate-200 truncate pt-0.5">
          Route Corridor: {routeCorridorText}
        </p>
      </div>
    </div>
  );
}
