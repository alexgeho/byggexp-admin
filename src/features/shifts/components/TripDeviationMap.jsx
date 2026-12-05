import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';

// Route control (owner 05.12): the planned route (blue, its corridor pale)
// and the part driven outside it (red). Only that part of the trip is ever
// stored; the rest of the drive never leaves the phone.
const BLUE = '#1677ff';
const RED = '#ff4d4f';

export default function TripDeviationMap({ points = [], plannedRoute = null, fromLabel = '', toLabel = '', height = 360 }) {
  const elRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let map = null;
    let observer = null;
    (async () => {
      const mod = await import('leaflet');
      const L = mod.default ?? mod;
      if (cancelled || !elRef.current) return;
      map = L.map(elRef.current, { zoomControl: true, attributionControl: true, zoomSnap: 0.25 });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap',
      }).addTo(map);
      const layers = [];
      const route = Array.isArray(plannedRoute?.points) ? plannedRoute.points : [];
      // A view first: Leaflet can't open the permanent address labels (or
      // fit) on a map that has none yet.
      const first = route[0] || points[0];
      if (first) map.setView(first, 9);
      if (route.length > 1) {
        const corridorKm = Number(plannedRoute?.corridorKm) || 2;
        // The corridor as a wide pale band: its width follows the zoom, so it
        // is drawn per zoom level from the corridor in metres.
        const band = L.polyline(route, { color: BLUE, opacity: 0.15, lineCap: 'round', lineJoin: 'round' }).addTo(map);
        const widthAtZoom = () => {
          const center = map.getCenter();
          const metersPerPixel =
            (40075016.686 * Math.abs(Math.cos((center.lat * Math.PI) / 180))) / 2 ** (map.getZoom() + 8);
          band.setStyle({ weight: Math.max(4, (corridorKm * 2000) / metersPerPixel) });
        };
        map.on('zoomend', widthAtZoom);
        layers.push(band, L.polyline(route, { color: BLUE, weight: 4 }).addTo(map));
        // Start and end of the road, with their addresses.
        [[route[0], fromLabel], [route[route.length - 1], toLabel || plannedRoute?.toLocation]].forEach(([at, label]) => {
          const dot = L.circleMarker(at, { radius: 7, color: '#fff', weight: 2, fillColor: BLUE, fillOpacity: 1 }).addTo(map);
          if (label) dot.bindTooltip(String(label), { permanent: true, direction: 'top', offset: [0, -8] });
          layers.push(dot);
        });
        setTimeout(widthAtZoom, 0);
      }
      if (points.length > 0) {
        layers.push(L.polyline(points, { color: RED, weight: 4 }).addTo(map));
      }
      const group = L.featureGroup(layers);
      // Fit once the card has its real size (it is 0 wide while it mounts).
      const fit = () => {
        if (cancelled || !map) return;
        map.invalidateSize();
        if (layers.length) map.fitBounds(group.getBounds(), { paddingTopLeft: [24, 48], paddingBottomRight: [24, 24], animate: false });
      };
      fit();
      // Refit whenever the box changes size (cards settle after mounting).
      if (typeof ResizeObserver !== 'undefined' && elRef.current) {
        observer = new ResizeObserver(() => fit());
        observer.observe(elRef.current);
      }
      [100, 400, 1000].forEach((d) => setTimeout(fit, d));
    })();
    return () => {
      cancelled = true;
      if (observer) observer.disconnect();
      if (map) map.remove();
    };
  }, [points, plannedRoute, fromLabel, toLabel]);

  return <div ref={elRef} style={{ height, width: '100%', borderRadius: 8, overflow: 'hidden' }} />;
}
