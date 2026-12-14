import { useEffect, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { checkAndNotifyMapsQuotaError, type LatLngPoint } from './deliveryCourier';

export const OUTLET_TEXT_ADDRESS = 'Jl. Braga No. 17, Bandung';

// Broad initial map viewport for Bandung before Places API resolves the outlet location
export const BANDUNG_CITY_VIEWPORT: LatLngPoint = {
  lat: -6.9175,
  lng: 107.6191,
};

let cachedOutletPoint: LatLngPoint | null = null;
let cachedOutletAddress: string | null = null;
let outletLookupPromise: Promise<{ point: LatLngPoint; address: string } | null> | null = null;
let outletLookupAttempted = false;

export function useOutletLocation() {
  const placesLib = useMapsLibrary('places');
  const [outletPoint, setOutletPoint] = useState<LatLngPoint | null>(cachedOutletPoint);
  const [outletAddress, setOutletAddress] = useState<string>(
    cachedOutletAddress || OUTLET_TEXT_ADDRESS,
  );

  useEffect(() => {
    if (cachedOutletPoint) {
      setOutletPoint(cachedOutletPoint);
      if (cachedOutletAddress) setOutletAddress(cachedOutletAddress);
      return;
    }
    if (
      !placesLib ||
      outletLookupAttempted ||
      !import.meta.env.VITE_GOOGLE_MAPS_API_KEY
    ) {
      return;
    }

    let cancelled = false;
    outletLookupAttempted = true;

    let activeLookup = outletLookupPromise;
    if (!activeLookup) {
      activeLookup = placesLib.Place.searchByText({
        textQuery: 'Jalan Braga No. 17, Braga, Sumur Bandung, Bandung',
        fields: ['location', 'formattedAddress'],
        maxResultCount: 1,
        language: 'id',
        region: 'id',
      })
        .then(({ places }) => {
          const first = places?.[0];
          const loc = first?.location;
          if (!loc) return null;
          const pt = { lat: loc.lat(), lng: loc.lng() };
          const addr = first.formattedAddress || OUTLET_TEXT_ADDRESS;
          cachedOutletPoint = pt;
          cachedOutletAddress = addr;
          return { point: pt, address: addr };
        })
        .catch((err: unknown) => {
          checkAndNotifyMapsQuotaError(err);
          console.error('Outlet lookup failed:', err);
          return null;
        });
      outletLookupPromise = activeLookup;
    }

    activeLookup.then((res) => {
      if (cancelled || !res) return;
      setOutletPoint(res.point);
      setOutletAddress(res.address);
    });

    return () => {
      cancelled = true;
    };
  }, [placesLib]);

  return {
    outletPoint,
    outletAddress,
    viewportCenter: outletPoint || BANDUNG_CITY_VIEWPORT,
  };
}
