import { useEffect, useRef } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import { checkAndNotifyMapsQuotaError, type LatLngPoint } from '../lib/deliveryCourier';

export interface ComputedRouteSummary {
  distanceKm: number;
  durationMinutes: number;
  durationText: string;
  pathPoints: LatLngPoint[];
}

interface RouteLayerProps {
  origin: string | LatLngPoint;
  destination: LatLngPoint | null;
  strokeColor?: string;
  fitViewport?: boolean;
  onRouteComputed?: (summary: ComputedRouteSummary) => void;
  onRouteError?: (errMessage: string) => void;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

function serializeEndpoint(ep: string | LatLngPoint | null): string {
  if (!ep) return '';
  if (typeof ep === 'string') return ep.trim();
  return `${ep.lat.toFixed(5)},${ep.lng.toFixed(5)}`;
}

export function RouteLayer({
  origin,
  destination,
  strokeColor = '#9E5329',
  fitViewport = true,
  onRouteComputed,
  onRouteError,
}: RouteLayerProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const originRef = useRef(origin);
  const destRef = useRef(destination);
  const onRouteComputedRef = useRef(onRouteComputed);
  const onRouteErrorRef = useRef(onRouteError);

  useEffect(() => {
    originRef.current = origin;
    destRef.current = destination;
    onRouteComputedRef.current = onRouteComputed;
    onRouteErrorRef.current = onRouteError;
  });

  const originKey = serializeEndpoint(origin);
  const destLat = destination?.lat ?? null;
  const destLng = destination?.lng ?? null;

  useEffect(() => {
    if (!originKey || destLat === null || destLng === null) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      return;
    }

    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${originKey}->${destLat.toFixed(5)},${destLng.toFixed(5)}:DRIVING`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: originRef.current,
        destination: { lat: destLat, lng: destLng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (!routes || routes.length === 0) {
          onRouteErrorRef.current?.('Rute tidak ditemukan untuk titik ini.');
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor,
            strokeOpacity: 0.92,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (fitViewport && primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 44);
        }

        const distanceMeters = primaryRoute.distanceMeters ?? 0;
        const durationMillis = primaryRoute.durationMillis ?? 0;
        const distanceKm = Math.max(0.2, Number((distanceMeters / 1000).toFixed(2)));
        const durationMinutes = Math.max(3, Math.round(durationMillis / 60000));
        const rawPath = primaryRoute.path ?? [];
        const pathPoints: LatLngPoint[] = rawPath.map((pt) => {
          const latVal = (pt as unknown as { lat: number | (() => number) }).lat;
          const lngVal = (pt as unknown as { lng: number | (() => number) }).lng;
          return {
            lat: typeof latVal === 'function' ? latVal.call(pt) : Number(latVal),
            lng: typeof lngVal === 'function' ? lngVal.call(pt) : Number(lngVal),
          };
        });

        onRouteComputedRef.current?.({
          distanceKm,
          durationMinutes,
          durationText: `${durationMinutes} mnt`,
          pathPoints,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        checkAndNotifyMapsQuotaError(err);
        console.error('Route computation halted:', err);
        onRouteErrorRef.current?.(
          err instanceof Error ? err.message : 'Gagal menghitung rute.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destLat, destLng, strokeColor, fitViewport]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}
