import { AdvancedMarker, Map as GoogleMap } from '@vis.gl/react-google-maps';
import { Bike, Coffee, MapPin, Phone } from 'lucide-react';
import {
  getCourierConfig,
  type LatLngPoint,
  TRACKING_STEPS,
} from '../lib/deliveryCourier';
import {
  OUTLET_TEXT_ADDRESS,
  useOutletLocation,
} from '../lib/useOutletLocation';
import type { Order } from '../types';
import { type ComputedRouteSummary, RouteLayer } from './RouteLayer';

interface LiveDeliveryMapProps {
  order: Order;
  onRoutePathReady?: (points: LatLngPoint[]) => void;
}

export function LiveDeliveryMap({ order, onRoutePathReady }: LiveDeliveryMapProps) {
  const { outletPoint, viewportCenter } = useOutletLocation();
  const hasMapsKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

  const hasCustomerCoords =
    typeof order.customerLat === 'number' &&
    typeof order.customerLng === 'number' &&
    (order.customerLat !== 0 || order.customerLng !== 0);

  const hasDriverCoords =
    typeof order.driverLat === 'number' &&
    typeof order.driverLng === 'number' &&
    (order.driverLat !== 0 || order.driverLng !== 0);

  const customerPoint: LatLngPoint | null = hasCustomerCoords
    ? { lat: order.customerLat, lng: order.customerLng }
    : null;

  const driverPoint: LatLngPoint | null = hasDriverCoords
    ? { lat: order.driverLat, lng: order.driverLng }
    : null;

  const courierCfg = getCourierConfig(order.deliveryProvider || 'Gojek');
  const activeStep = TRACKING_STEPS.find(
    (s) => s.key === order.deliveryTrackingStatus,
  );

  return (
    <div className="space-y-3">
      {/* Live Courier Info Card */}
      <div className="rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/12 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: courierCfg.badgeColor }}
            >
              <Bike className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#4A2E1B] truncate">
                {order.deliveryProvider || 'Gojek'} · {courierCfg.serviceName}
              </p>
              <p className="text-[11px] text-[#4A2E1B]/70 truncate">
                {activeStep ? activeStep.label : 'Menunggu Konfirmasi Kurir'}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <p className="text-xs font-mono font-bold text-[#9E5329] tabular-nums">
              {order.deliveryDistanceKm > 0 ? `${order.deliveryDistanceKm.toFixed(2)} km` : '-'}
            </p>
            <p className="text-[11px] text-[#4A2E1B]/65 font-mono tabular-nums">
              {order.deliveryDurationText || '10–18 mnt'}
            </p>
          </div>
        </div>

        {order.driverName && (
          <div className="pt-2 border-t border-[#4A2E1B]/10 flex items-center justify-between gap-2 text-xs">
            <div>
              <p className="font-semibold text-[#4A2E1B]">
                Driver: {order.driverName}
              </p>
              <p className="text-[11px] font-mono text-[#4A2E1B]/70">
                Plat: {order.driverPlate}
              </p>
            </div>
            {order.driverPhone && (
              <a
                href={`tel:${order.driverPhone}`}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-[#4A2E1B]/15 text-[#4A2E1B] text-[11px] font-semibold inline-flex items-center gap-1 hover:border-[#9E5329]"
              >
                <Phone className="w-3 h-3 text-[#9E5329]" />
                <span>{order.driverPhone}</span>
              </a>
            )}
          </div>
        )}
      </div>

      {/* Live Map Viewport */}
      {hasMapsKey ? (
        <div className="h-60 w-full rounded-xl overflow-hidden border border-[#4A2E1B]/15 bg-[#EFE7DF]">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={driverPoint || customerPoint || viewportCenter}
            defaultZoom={14}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            {outletPoint && (
              <AdvancedMarker position={outletPoint} title="Outlet Goedang Kopi Braga">
                <div className="px-2 py-1 rounded-lg bg-[#4A2E1B] text-white text-[10px] font-bold shadow-md border border-white flex items-center gap-1">
                  <Coffee className="w-3 h-3 text-[#E5A97C]" />
                  <span>Outlet</span>
                </div>
              </AdvancedMarker>
            )}

            {customerPoint && (
              <AdvancedMarker position={customerPoint} title="Lokasi Pengantaran">
                <div className="px-2 py-1 rounded-lg bg-[#9E5329] text-white text-[10px] font-bold shadow-md border border-white flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  <span>Tujuan</span>
                </div>
              </AdvancedMarker>
            )}

            {driverPoint && (
              <AdvancedMarker
                position={driverPoint}
                title={`Kurir ${order.deliveryProvider || 'Gojek'}: ${order.driverName || 'Aktif'}`}
              >
                <div
                  className="px-2.5 py-1 rounded-full text-white text-[10px] font-bold shadow-lg border-2 border-white flex items-center gap-1"
                  style={{ backgroundColor: courierCfg.badgeColor }}
                >
                  <Bike className="w-3 h-3" />
                  <span>{order.deliveryProvider || 'Kurir'}</span>
                </div>
              </AdvancedMarker>
            )}

            <RouteLayer
              origin={outletPoint || OUTLET_TEXT_ADDRESS}
              destination={customerPoint}
              strokeColor={courierCfg.badgeColor}
              onRouteComputed={(summary: ComputedRouteSummary) => {
                onRoutePathReady?.(summary.pathPoints);
              }}
            />
          </GoogleMap>
        </div>
      ) : (
        <div className="rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/12 p-4 text-xs text-[#4A2E1B]/75">
          Peta pelacakan real-time siap diaktifkan dengan kunci Google Maps Platform.
        </div>
      )}
    </div>
  );
}
