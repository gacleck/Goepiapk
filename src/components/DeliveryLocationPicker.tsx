import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import {
  Bike,
  CheckCircle2,
  Coffee,
  LocateFixed,
  MapPin,
  Navigation,
  Search,
} from 'lucide-react';
import { formatRupiah } from '../data/seedCatalog';
import {
  calculateCourierFare,
  checkAndNotifyMapsQuotaError,
  computeHaversineKm,
  COURIER_PROVIDERS,
  formatCourierEta,
  type LatLngPoint,
} from '../lib/deliveryCourier';
import { useAutocompleteSuggestions } from '../lib/useAutocompleteSuggestions';
import {
  OUTLET_TEXT_ADDRESS,
  useOutletLocation,
} from '../lib/useOutletLocation';
import type { DeliveryProvider } from '../types';
import { type ComputedRouteSummary, RouteLayer } from './RouteLayer';

export interface DeliverySelectionResult {
  address: string;
  lat: number;
  lng: number;
  distanceKm: number;
  durationMinutes: number;
  durationText: string;
  provider: Exclude<DeliveryProvider, ''>;
  fee: number;
}

interface DeliveryLocationPickerProps {
  address: string;
  lat: number | null;
  lng: number | null;
  provider: Exclude<DeliveryProvider, ''>;
  showProviderSelector?: boolean;
  onChangeSelection: (next: DeliverySelectionResult) => void;
}

export function DeliveryLocationPicker({
  address,
  lat,
  lng,
  provider,
  showProviderSelector = true,
  onChangeSelection,
}: DeliveryLocationPickerProps) {
  const { outletPoint, viewportCenter } = useOutletLocation();
  const hasMapsKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

  const [searchInput, setSearchInput] = useState('');
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsNotice, setGpsNotice] = useState('');
  const [routeDurationMin, setRouteDurationMin] = useState(12);
  const [distanceKm, setDistanceKm] = useState(1.8);
  const [routeSource, setRouteSource] = useState<'routes' | 'estimate'>('estimate');

  const destinationPoint = useMemo<LatLngPoint | null>(() => {
    if (lat !== null && lng !== null && (lat !== 0 || lng !== 0)) {
      return { lat, lng };
    }
    return null;
  }, [lat, lng]);

  const autocompleteOptions = useMemo<Partial<google.maps.places.AutocompleteRequest>>(
    () => ({
      includedRegionCodes: ['id'],
      language: 'id',
      region: 'id',
      locationBias: {
        center: viewportCenter,
        radius: 18000,
      },
    }),
    [viewportCenter],
  );

  const { suggestions, isLoading: searchingPlaces, error: placesError, retry, resetSession } =
    useAutocompleteSuggestions(searchInput, autocompleteOptions);

  const emitSelection = useCallback(
    (
      nextAddr: string,
      nextLat: number,
      nextLng: number,
      nextDist: number,
      nextDurMin: number,
      nextProvider: Exclude<DeliveryProvider, ''>,
    ) => {
      const fee = calculateCourierFare(nextProvider, nextDist);
      onChangeSelection({
        address: nextAddr,
        lat: nextLat,
        lng: nextLng,
        distanceKm: nextDist,
        durationMinutes: nextDurMin,
        durationText: `${nextDurMin} mnt`,
        provider: nextProvider,
        fee,
      });
    },
    [onChangeSelection],
  );

  // Sync fee whenever provider changes externally or internally
  const handleSelectProvider = (nextProvider: Exclude<DeliveryProvider, ''>) => {
    const activeLat = destinationPoint?.lat ?? viewportCenter.lat;
    const activeLng = destinationPoint?.lng ?? viewportCenter.lng;
    emitSelection(
      address,
      activeLat,
      activeLng,
      distanceKm,
      routeDurationMin,
      nextProvider,
    );
  };

  const handlePlaceSelect = async (
    suggestion: google.maps.places.AutocompleteSuggestion,
  ) => {
    if (!suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({
        fields: ['location', 'formattedAddress', 'displayName'],
      });
      if (place.location) {
        const nextLat = Number(place.location.lat().toFixed(6));
        const nextLng = Number(place.location.lng().toFixed(6));
        const label =
          place.formattedAddress ||
          place.displayName ||
          suggestion.placePrediction.text.text;
        const estDist = computeHaversineKm(outletPoint || viewportCenter, {
          lat: nextLat,
          lng: nextLng,
        });
        const estDur = Math.max(6, Math.round(estDist * 3.5));
        setDistanceKm(estDist);
        setRouteDurationMin(estDur);
        setSearchInput('');
        setGpsNotice('');
        resetSession();
        emitSelection(label, nextLat, nextLng, estDist, estDur, provider);
      }
    } catch (err: unknown) {
      checkAndNotifyMapsQuotaError(err);
      console.error('Place detail fetch halted:', err);
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsNotice('Perangkat tidak mendukung akses GPS browser.');
      return;
    }
    setLocatingGps(true);
    setGpsNotice('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        const estDist = computeHaversineKm(outletPoint || viewportCenter, {
          lat: nextLat,
          lng: nextLng,
        });
        const estDur = Math.max(6, Math.round(estDist * 3.5));
        const nextAddr =
          address.trim() && !address.startsWith('Titik GPS')
            ? address
            : `Titik GPS Pembeli (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)})`;
        setDistanceKm(estDist);
        setRouteDurationMin(estDur);
        setLocatingGps(false);
        setGpsNotice('Lokasi GPS aktif berhasil diperbarui.');
        emitSelection(nextAddr, nextLat, nextLng, estDist, estDur, provider);
      },
      () => {
        setLocatingGps(false);
        setGpsNotice('Izin GPS ditolak. Geser pin atau klik langsung di peta Bandung.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handlePinMoved = (nextLat: number, nextLng: number) => {
    const roundedLat = Number(nextLat.toFixed(6));
    const roundedLng = Number(nextLng.toFixed(6));
    const estDist = computeHaversineKm(outletPoint || viewportCenter, {
      lat: roundedLat,
      lng: roundedLng,
    });
    const estDur = Math.max(6, Math.round(estDist * 3.5));
    const nextAddr = address.trim()
      ? address
      : `Pin Peta Bandung (${roundedLat.toFixed(4)}, ${roundedLng.toFixed(4)})`;
    setDistanceKm(estDist);
    setRouteDurationMin(estDur);
    setGpsNotice('Titik pin pengantaran diperbarui. Menghitung jarak rute...');
    emitSelection(nextAddr, roundedLat, roundedLng, estDist, estDur, provider);
  };

  const handleMapClick = (ev: MapMouseEvent) => {
    const clicked = ev.detail.latLng;
    if (!clicked) return;
    handlePinMoved(clicked.lat, clicked.lng);
  };

  const handleRouteComputed = useCallback(
    (summary: ComputedRouteSummary) => {
      setDistanceKm(summary.distanceKm);
      setRouteDurationMin(summary.durationMinutes);
      setRouteSource('routes');
      if (destinationPoint) {
        emitSelection(
          address,
          destinationPoint.lat,
          destinationPoint.lng,
          summary.distanceKm,
          summary.durationMinutes,
          provider,
        );
      }
    },
    [address, destinationPoint, emitSelection, provider],
  );

  // When no destination pin exists yet and outletPoint resolves, keep initial sensible state
  useEffect(() => {
    if (!destinationPoint && outletPoint) {
      setDistanceKm(1.2);
      setRouteDurationMin(10);
    }
  }, [destinationPoint, outletPoint]);

  return (
    <div className="space-y-3.5">
      {/* Search Places + GPS Button */}
      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#4A2E1B]/45 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari jalan/gedung tujuan di Bandung..."
              className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#4A2E1B]/15 text-xs bg-[#FAF6F2] text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#9E5329]"
            />
          </div>
          <button
            type="button"
            disabled={locatingGps}
            onClick={handleUseGps}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#4A2E1B] hover:bg-[#3A2314] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            <span>{locatingGps ? 'Mencari GPS...' : 'Gunakan GPS'}</span>
          </button>
        </div>

        {searchingPlaces && (
          <p className="text-[11px] text-[#4A2E1B]/65">Mencari lokasi di Bandung...</p>
        )}

        {placesError && (
          <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span>Pencarian alamat sementara tidak tersedia. Klik peta atau pakai GPS.</span>
            <button type="button" onClick={retry} className="underline font-semibold shrink-0">
              Coba Lagi
            </button>
          </div>
        )}

        {suggestions.length > 0 && (
          <ul className="bg-white border border-[#4A2E1B]/15 rounded-xl divide-y divide-[#4A2E1B]/10 max-h-44 overflow-y-auto shadow-md">
            {suggestions.map((s) => {
              const pred = s.placePrediction;
              if (!pred) return null;
              return (
                <li key={pred.placeId || pred.text.text}>
                  <button
                    type="button"
                    onClick={() => void handlePlaceSelect(s)}
                    className="w-full text-left px-3 py-2.5 text-xs text-[#4A2E1B] hover:bg-[#FAF6F2] flex items-start gap-2"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[#9E5329] shrink-0 mt-0.5" />
                    <span>{pred.text.text}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {gpsNotice && <p className="text-[11px] text-[#9E5329] font-medium">{gpsNotice}</p>}
      </div>

      {/* Interactive Map Picker */}
      {hasMapsKey ? (
        <div className="space-y-1.5">
          <div className="h-56 w-full rounded-xl overflow-hidden border border-[#4A2E1B]/15 bg-[#EFE7DF]">
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={destinationPoint || viewportCenter}
              defaultZoom={14}
              gestureHandling="greedy"
              disableDefaultUI={false}
              streetViewControl={false}
              mapTypeControl={false}
              onClick={handleMapClick}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
            >
              {outletPoint && (
                <AdvancedMarker position={outletPoint} title="Goedang Kopi Braga (Jl. Braga No. 17)">
                  <div className="px-2 py-1 rounded-lg bg-[#4A2E1B] text-white text-[10px] font-bold shadow-md border border-white flex items-center gap-1">
                    <Coffee className="w-3 h-3 text-[#E5A97C]" />
                    <span>Braga 17</span>
                  </div>
                </AdvancedMarker>
              )}

              {destinationPoint && (
                <AdvancedMarker
                  position={destinationPoint}
                  draggable
                  onDragEnd={(ev) => {
                    if (ev.latLng) {
                      handlePinMoved(ev.latLng.lat(), ev.latLng.lng());
                    }
                  }}
                  title="Titik Pengantaran Pembeli (Geser untuk sesuaikan)"
                >
                  <div className="px-2 py-1 rounded-lg bg-[#9E5329] text-white text-[10px] font-bold shadow-md border border-white flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    <span>Lokasi Kamu</span>
                  </div>
                </AdvancedMarker>
              )}

              <RouteLayer
                origin={outletPoint || OUTLET_TEXT_ADDRESS}
                destination={destinationPoint}
                onRouteComputed={handleRouteComputed}
                onRouteError={() => setRouteSource('estimate')}
              />
            </GoogleMap>
          </div>
          <p className="text-[11px] text-[#4A2E1B]/65">
            Klik peta atau geser pin merah untuk menentukan titik antar presisi.
          </p>
        </div>
      ) : (
        <div className="rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/15 p-3 text-xs text-[#4A2E1B]/75">
          Gunakan tombol GPS atau isi alamat lengkap Bandung untuk menghitung jarak kurir.
        </div>
      )}

      {/* Detailed Street & Landmark Address Input */}
      <div>
        <label
          htmlFor="delivery-address-detail"
          className="block text-xs font-medium text-[#4A2E1B] mb-1"
        >
          Alamat Lengkap & Patokan Pengantaran
        </label>
        <input
          id="delivery-address-detail"
          type="text"
          value={address}
          onChange={(e) => {
            const nextAddr = e.target.value;
            emitSelection(
              nextAddr,
              destinationPoint?.lat ?? viewportCenter.lat,
              destinationPoint?.lng ?? viewportCenter.lng,
              distanceKm,
              routeDurationMin,
              provider,
            );
          }}
          placeholder="Contoh: Jl. Riau No. 42, sebelah gerbang utama..."
          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#4A2E1B]/15 text-xs bg-[#FAF6F2] text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#9E5329]"
        />
      </div>

      {/* Distance & Duration Summary Strip */}
      <div className="rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/12 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-[#4A2E1B]">
          <Navigation className="w-3.5 h-3.5 text-[#9E5329] shrink-0" />
          <span>
            Jarak dari Jl. Braga No. 17:{' '}
            <strong className="font-mono tabular-nums">{distanceKm.toFixed(2)} km</strong>
          </span>
        </div>
        <span className="font-mono tabular-nums text-[#9E5329] font-semibold shrink-0">
          {routeSource === 'routes' ? `Rute ~${routeDurationMin} mnt` : `Est. ~${routeDurationMin} mnt`}
        </span>
      </div>

      {/* Real-Time Courier Comparison (Gojek / Grab / inDriver) */}
      {showProviderSelector && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#4A2E1B]">
            Pilih Kurir Pengantaran Real-Time
          </p>
          <div className="space-y-2">
            {COURIER_PROVIDERS.map((cp) => {
              const active = provider === cp.id;
              const fare = calculateCourierFare(cp.id, distanceKm);
              const etaText = formatCourierEta(cp.id, routeDurationMin);
              return (
                <button
                  key={cp.id}
                  type="button"
                  onClick={() => handleSelectProvider(cp.id)}
                  className={`w-full p-3 rounded-xl border text-left transition-colors flex items-center justify-between gap-3 ${
                    active
                      ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                      : 'bg-[#FAF6F2] text-[#4A2E1B] border-[#4A2E1B]/12 hover:border-[#9E5329]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: cp.badgeColor }}
                    >
                      <Bike className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">
                        {cp.id} · {cp.serviceName}
                      </p>
                      <p
                        className={`text-[11px] truncate ${
                          active ? 'text-white/75' : 'text-[#4A2E1B]/65'
                        }`}
                      >
                        {etaText} · {distanceKm.toFixed(1)} km
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono font-bold tabular-nums">
                      {formatRupiah(fare)}
                    </span>
                    {active && <CheckCircle2 className="w-4 h-4 text-[#E5A97C]" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
