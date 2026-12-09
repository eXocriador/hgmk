import { cn } from '../ui/cn';
import type { LatLng } from '@hgmk/protocol';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';

// Plain Leaflet (BSD-2): react-leaflet was dropped for its Hippocratic-2.1 licence.
// Pins are vector CircleMarkers: default Leaflet icons get lost in the Vite bundle, and a
// circle reads from afar on a projector.

// Our own cache of OSM tiles (api `routes/tiles.ts`): browsers never call tile.openstreetmap.org.
const TILES = '/tiles/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

type View = { center: LatLng; zoom: number };

/** One map per mount; `view` is the initial view only. */
function useLeaflet(view: View, scrollWheelZoom: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const initial = useRef({ view, scrollWheelZoom });

  useEffect(() => {
    if (!ref.current) return;
    const { view: v, scrollWheelZoom: wheel } = initial.current;
    const m = L.map(ref.current, { center: v.center, zoom: v.zoom, scrollWheelZoom: wheel });
    L.tileLayer(TILES, { attribution: ATTRIBUTION }).addTo(m);
    setMap(m);
    return () => {
      m.remove();
      setMap(null);
    };
  }, []);

  return { ref, map };
}

const frame = (className?: string) => cn('overflow-hidden rounded-surface border border-line', className);

export function MapPick({
  view,
  value,
  onPick,
  className,
}: {
  view: View;
  value: LatLng | null;
  onPick: (p: LatLng) => void;
  className?: string;
}) {
  const { ref, map } = useLeaflet(view, true);

  useEffect(() => {
    if (!map) return;
    const click = (e: L.LeafletMouseEvent) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
    map.on('click', click);
    return () => {
      map.off('click', click);
    };
  }, [map, onPick]);

  useEffect(() => {
    if (!map || !value) return;
    const pin = L.circleMarker(value, { radius: 10, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(map);
    return () => {
      pin.remove();
    };
  }, [map, value]);

  return (
    <div className={frame(className)}>
      <div ref={ref} className="size-full" />
    </div>
  );
}

export function MapReveal({
  points,
  correct,
  radiusKm,
  view,
  mine,
  className,
}: {
  points: LatLng[];
  correct: LatLng;
  radiusKm: number;
  view: View;
  mine?: LatLng | null;
  className?: string;
}) {
  const { ref, map } = useLeaflet(view, false);

  useEffect(() => {
    if (!map) return;
    const group = L.layerGroup();
    if (radiusKm > 0) L.circle(correct, { radius: radiusKm * 1000, color: '#16a34a', fillOpacity: 0.15 }).addTo(group);
    for (const p of points) {
      L.circleMarker(p, { radius: 6, color: '#1e3a8a', weight: 1, fillColor: '#3b82f6', fillOpacity: 0.7 }).addTo(group);
    }
    if (mine) L.circleMarker(mine, { radius: 9, color: '#fff', weight: 3, fillColor: '#f59e0b', fillOpacity: 1 }).addTo(group);
    L.circleMarker(correct, { radius: 11, color: '#fff', weight: 3, fillColor: '#16a34a', fillOpacity: 1 }).addTo(group);
    group.addTo(map);
    return () => {
      group.remove();
    };
  }, [map, points, correct, radiusKm, mine]);

  return (
    <div className={frame(className)}>
      <div ref={ref} className="size-full" />
    </div>
  );
}
