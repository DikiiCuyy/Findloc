import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, CarFront, Crosshair, Footprints, LocateFixed, MapPin, Navigation, RotateCcw,
} from 'lucide-react';
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { divIcon, latLngBounds } from 'leaflet';
import type { LatLngExpression, Marker as LeafletMarker } from 'leaflet';
import { api } from './api';
import { PageShell } from './components';
import { fetchRoute, type CalculatedRoute, type RoutePoint, type TravelMode } from './routing';
import type { Business } from './types';

const originIcon = divIcon({
  className: 'directions-origin-icon',
  html: '<span>AWAL</span>',
  iconSize: [48, 30],
  iconAnchor: [24, 15],
});

function MapClickSelector({ enabled, onSelect }: {
  enabled: boolean;
  onSelect: (point: RoutePoint) => void;
}) {
  useMapEvents({
    click(event) {
      if (enabled) onSelect({ latitude: event.latlng.lat, longitude: event.latlng.lng });
    },
  });
  return null;
}

function MapViewport({ destination, origin, route }: {
  destination: RoutePoint;
  origin: RoutePoint | null;
  route: CalculatedRoute | null;
}) {
  const map = useMap();
  useEffect(() => {
    if (route) {
      map.fitBounds(latLngBounds(route.coordinates), { padding: [34, 34], maxZoom: 16 });
      return;
    }
    if (origin) {
      map.fitBounds(latLngBounds(
        [origin.latitude, origin.longitude],
        [destination.latitude, destination.longitude],
      ), { padding: [34, 34], maxZoom: 16 });
      return;
    }
    map.setView([destination.latitude, destination.longitude], 15);
  }, [destination, map, origin, route]);
  return null;
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(meters / 1000)} km`;
}

function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `±${minutes} menit`;
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return remaining ? `±${hours} jam ${remaining} menit` : `±${hours} jam`;
}

export default function DirectionsPage() {
  const { id } = useParams();
  const [business, setBusiness] = useState<Business | null>(null);
  const [loadingBusiness, setLoadingBusiness] = useState(true);
  const [businessError, setBusinessError] = useState('');
  const [origin, setOrigin] = useState<RoutePoint | null>(null);
  const [mode, setMode] = useState<TravelMode>('driving');
  const [route, setRoute] = useState<CalculatedRoute | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');
  const [locationMessage, setLocationMessage] = useState('');
  const [selectingOrigin, setSelectingOrigin] = useState(false);
  const routeRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    setBusiness(null);
    setBusinessError('');
    setLoadingBusiness(true);
    api<Business>(`/umkm/${id}`)
      .then((result) => {
        if (!active) return;
        const latitude = Number(result.latitude);
        const longitude = Number(result.longitude);
        if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
          setBusinessError('Koordinat lokasi usaha belum tersedia atau tidak valid.');
          return;
        }
        setBusiness(result);
      })
      .catch((cause: Error) => {
        if (active) setBusinessError(cause.message);
      })
      .finally(() => {
        if (active) setLoadingBusiness(false);
      });
    return () => { active = false; };
  }, [id]);

  useEffect(() => () => routeRequest.current?.abort(), []);

  const destination = useMemo<RoutePoint | null>(() => business
    ? { latitude: Number(business.latitude), longitude: Number(business.longitude) }
    : null, [business]);
  const mapCenter = useMemo<LatLngExpression | null>(() => destination
    ? [destination.latitude, destination.longitude]
    : null, [destination]);

  const updateOrigin = (point: RoutePoint) => {
    routeRequest.current?.abort();
    routeRequest.current = null;
    setOrigin(point);
    setRoute(null);
    setRouteError('');
    setRouteLoading(false);
    setSelectingOrigin(false);
    setLocationMessage('Titik awal tersimpan. Pilih “Tampilkan rute” untuk menghitung jalur.');
  };

  const useCurrentLocation = () => {
    setLocationMessage('');
    if (!navigator.geolocation) {
      setLocationMessage('GPS tidak tersedia di browser ini. Pilih titik awal manual di peta.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => updateOrigin({ latitude: coords.latitude, longitude: coords.longitude }),
      () => setLocationMessage('Lokasi tidak aktif atau izin ditolak. Pilih titik awal secara manual di peta.'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
    setLocationMessage('Meminta izin lokasi dari browser...');
  };

  const changeMode = (nextMode: TravelMode) => {
    if (nextMode === mode) return;
    routeRequest.current?.abort();
    routeRequest.current = null;
    setMode(nextMode);
    setRoute(null);
    setRouteError('');
    setRouteLoading(false);
    if (origin) setLocationMessage('Mode rute berubah. Tampilkan rute untuk menghitung ulang.');
  };

  const showRoute = async () => {
    if (!origin || !destination) {
      setRouteError('Tentukan titik awal terlebih dahulu dengan GPS atau pilih titik di peta.');
      return;
    }
    routeRequest.current?.abort();
    const controller = new AbortController();
    routeRequest.current = controller;
    setRoute(null);
    setRouteError('');
    setRouteLoading(true);
    setLocationMessage('');
    try {
      const result = await fetchRoute(origin, destination, mode, controller.signal);
      if (!controller.signal.aborted) setRoute(result);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setRouteError(cause instanceof Error ? cause.message : 'Rute tidak dapat dihitung. Coba lagi.');
      }
    } finally {
      if (routeRequest.current === controller) {
        routeRequest.current = null;
        setRouteLoading(false);
      }
    }
  };

  if (loadingBusiness) {
    return <PageShell><main className="page-wrap"><div className="loading-panel"><span className="spinner" />Memuat lokasi tujuan...</div></main></PageShell>;
  }
  if (businessError || !business || !destination || !mapCenter) {
    return <PageShell><main className="page-wrap"><Link to={id ? `/umkm/${id}` : '/'} className="back-link"><ArrowLeft size={16} /> Kembali ke usaha</Link><div className="error-panel"><b>Lokasi tujuan tidak dapat dimuat</b><span>{businessError || 'Usaha tidak ditemukan.'}</span></div></main></PageShell>;
  }

  return (
    <PageShell>
      <main className="page-wrap directions-page">
        <Link to={`/umkm/${business.id}`} className="back-link"><ArrowLeft size={16} /> Kembali ke {business.name}</Link>
        <header className="directions-heading">
          <div><span className="eyebrow"><span className="eyebrow-dot" /> PETA FINDLOC</span><h1>Rute ke <em>{business.name}</em></h1><p>{business.address}</p></div>
          <span className="directions-private"><MapPin size={15} /> Lokasi awal tidak disimpan</span>
        </header>

        <div className="directions-layout">
          <section className="directions-map-card">
            <div className="directions-map-heading"><div><Navigation size={16} /><b>Peta rute</b></div><span>{route ? `Rute ${mode === 'walking' ? 'jalan kaki' : 'kendaraan'}` : 'Pilih titik awal untuk memulai'}</span></div>
            <MapContainer center={mapCenter} zoom={15} scrollWheelZoom className={`directions-map${selectingOrigin ? ' selecting-origin' : ''}`}>
              <MapViewport destination={destination} origin={origin} route={route} />
              <MapClickSelector enabled={selectingOrigin} onSelect={updateOrigin} />
              <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <CircleMarker center={[destination.latitude, destination.longitude]} radius={10} pathOptions={{ color: '#fff', weight: 3, fillColor: '#c76f55', fillOpacity: 1 }}>
                <Popup><div className="map-popup"><b>{business.name}</b><span>Tujuan</span><small>{business.address}</small></div></Popup>
              </CircleMarker>
              {origin && <Marker
                position={[origin.latitude, origin.longitude]}
                icon={originIcon}
                draggable
                eventHandlers={{
                  dragend: (event) => {
                    const point = (event.target as LeafletMarker).getLatLng();
                    updateOrigin({ latitude: point.lat, longitude: point.lng });
                  },
                }}
              >
                <Popup><div className="map-popup"><b>Titik awal</b><span>{origin.latitude.toFixed(5)}, {origin.longitude.toFixed(5)}</span><small>Geser pin atau pilih titik lain di peta.</small></div></Popup>
              </Marker>}
              {route && <Polyline positions={route.coordinates} pathOptions={{ color: '#4f8060', weight: 6, opacity: .88 }} />}
            </MapContainer>
            {selectingOrigin && <div className="directions-map-hint"><Crosshair size={15} /> Ketuk peta untuk memilih titik awal</div>}
            <div className="directions-map-foot"><span><MapPin size={14} /> Tujuan: {business.name}</span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">Data peta © OpenStreetMap</a></div>
          </section>

          <aside className="directions-controls">
            <section className="directions-control-panel">
              <span className="eyebrow">PILIH JENIS RUTE</span>
              <div className="directions-mode-picker">
                <button type="button" className={mode === 'driving' ? 'active' : ''} aria-pressed={mode === 'driving'} onClick={() => changeMode('driving')}><CarFront size={17} />Kendaraan</button>
                <button type="button" className={mode === 'walking' ? 'active' : ''} aria-pressed={mode === 'walking'} onClick={() => changeMode('walking')}><Footprints size={17} />Jalan kaki</button>
              </div>
              <div className="directions-origin-title"><span className="directions-origin-dot" /><b>Titik awal</b></div>
              <div className="directions-origin-value">{origin ? `${origin.latitude.toFixed(5)}, ${origin.longitude.toFixed(5)}` : 'Belum dipilih'}</div>
              <div className="directions-origin-actions">
                <button type="button" className="button button-outline" onClick={useCurrentLocation}><LocateFixed size={15} /> Gunakan lokasiku</button>
                <button type="button" className={`button button-outline ${selectingOrigin ? 'selected' : ''}`} onClick={() => {
                  setLocationMessage('');
                  setSelectingOrigin((current) => !current);
                }}><Crosshair size={15} />{selectingOrigin ? 'Batal pilih' : 'Pilih di peta'}</button>
              </div>
              {locationMessage && <p className="directions-location-message" role="status">{locationMessage}</p>}
              {routeError && <p className="directions-route-error" role="alert">{routeError}</p>}
              <button type="button" className="button button-dark directions-submit" disabled={!origin || routeLoading} onClick={showRoute}>
                {routeLoading ? <><span className="spinner" /> Menghitung rute...</> : route ? <><RotateCcw size={16} /> Hitung ulang rute</> : <><Navigation size={16} /> Tampilkan rute</>}
              </button>
            </section>

            {route
              ? <section className="directions-summary">
                <span className="eyebrow">RINGKASAN PERJALANAN</span>
                <div className="directions-metrics"><div><small>JARAK</small><b>{formatDistance(route.distanceMeters)}</b></div><div><small>ESTIMASI</small><b>{formatDuration(route.durationSeconds)}</b></div></div>
                <p>Perkiraan untuk rute {mode === 'walking' ? 'jalan kaki' : 'kendaraan'}. Waktu dapat berubah sesuai kondisi perjalanan.</p>
              </section>
              : <section className="directions-empty"><MapPin size={21} /><b>Rute akan tampil di sini</b><span>Tentukan titik awal, lalu tekan “Tampilkan rute”.</span></section>}

            <p className="directions-privacy-note">Saat meminta rute, koordinat awal dan tujuan dikirim ke layanan perutean publik OSRM-compatible untuk menghitung jalur. Lokasi awal hanya digunakan sementara di halaman ini.</p>
          </aside>
        </div>
      </main>
    </PageShell>
  );
}
