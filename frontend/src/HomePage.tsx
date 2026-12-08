import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, Crosshair, LocateFixed, MapPin, Search, SlidersHorizontal, Sparkles,
} from 'lucide-react';
import { Circle, CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { divIcon, latLng, latLngBounds } from 'leaflet';
import type { LatLngExpression, Marker as LeafletMarker } from 'leaflet';
import { api, mediaUrl } from './api';
import { BusinessCard, PageShell } from './components';
import { promotionTypeLabel } from './promotion-utils';
import type { Business } from './types';

interface Category {
  id: number;
  name: string;
  icon: string;
  color: string;
}

interface Promotion {
  id: number;
  title: string;
  description: string;
  businessName: string;
  umkmId: number;
  categoryIcon: string;
  isSponsored: number;
  image: string | null;
  promotionType: string;
}

const CAMPUS_CENTER: LatLngExpression = [-2.07, 106.1];
const INITIAL_BUSINESS_COUNT = 6;
const EARTH_RADIUS_METERS = 6_371_000;
const DEGREES_PER_RADIAN = 180 / Math.PI;
const selectedLocationIcon = divIcon({
  className: 'selected-location-marker',
  html: '<span></span>',
  iconSize: [28, 38],
  iconAnchor: [14, 36],
});

function getRadiusBounds(position: LatLngExpression, radiusKm: number) {
  const center = latLng(position);
  const angularRadius = (radiusKm * 1000) / EARTH_RADIUS_METERS;
  const latitudeRadians = (center.lat * Math.PI) / 180;
  const south = latitudeRadians - angularRadius;
  const north = latitudeRadians + angularRadius;
  const reachesPole = south <= -Math.PI / 2 || north >= Math.PI / 2;
  const longitudeDelta = reachesPole
    ? Math.PI
    : Math.asin(Math.min(1, Math.sin(angularRadius) / Math.cos(latitudeRadians)));

  return latLngBounds(
    [
      Math.max(-Math.PI / 2, south) * DEGREES_PER_RADIAN,
      center.lng - longitudeDelta * DEGREES_PER_RADIAN,
    ],
    [
      Math.min(Math.PI / 2, north) * DEGREES_PER_RADIAN,
      center.lng + longitudeDelta * DEGREES_PER_RADIAN,
    ],
  );
}

function MapRecenter({ position, radiusKm }: { position: LatLngExpression; radiusKm: number | null }) {
  const map = useMap();
  useEffect(() => {
    if (radiusKm) {
      map.fitBounds(getRadiusBounds(position, radiusKm), { padding: [18, 18], maxZoom: 14 });
      return;
    }
    map.setView(position, 14);
  }, [map, position, radiusKm]);
  return null;
}

function MapLocationPicker({ enabled, onSelect }: {
  enabled: boolean;
  onSelect: (latitude: number, longitude: number) => void;
}) {
  useMapEvents({
    click(event) {
      if (enabled) onSelect(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

export default function HomePage() {
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [searchText, setSearchText] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [radiusKm, setRadiusKm] = useState(3);
  const [origin, setOrigin] = useState<{ latitude: number; longitude: number } | null>(null);
  const [geoMessage, setGeoMessage] = useState('');
  const [selectingLocation, setSelectingLocation] = useState(false);
  const [visibleBusinessCount, setVisibleBusinessCount] = useState(INITIAL_BUSINESS_COUNT);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api<Category[]>('/categories').then(setCategories).catch((cause: Error) => setError(cause.message));
    api<Promotion[]>('/promotions').then(setPromotions).catch((cause: Error) => setError(cause.message));
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (searchText.trim()) params.set('search', searchText.trim());
    if (categoryId) params.set('categoryId', String(categoryId));
    if (origin) {
      params.set('latitude', String(origin.latitude));
      params.set('longitude', String(origin.longitude));
      params.set('radiusKm', String(radiusKm));
    }
    setLoading(true);
    setError('');
    api<Business[]>(`/umkm?${params.toString()}`)
      .then((items) => { if (active) setBusinesses(items); })
      .catch((cause: Error) => { if (active) setError(cause.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [searchText, categoryId, origin, radiusKm]);

  useEffect(() => {
    setVisibleBusinessCount(INITIAL_BUSINESS_COUNT);
  }, [searchText, categoryId, origin, radiusKm]);

  const mapCenter = useMemo<LatLngExpression>(() => origin ? [origin.latitude, origin.longitude] : CAMPUS_CENTER, [origin]);
  const visibleBusinesses = businesses.slice(0, visibleBusinessCount);
  const mapLegend = useMemo(() => {
    const categoryCounts = new Map<string, { name: string; color: string; count: number }>();
    businesses.forEach((business) => {
      const current = categoryCounts.get(business.category);
      if (current) current.count += 1;
      else categoryCounts.set(business.category, {
        name: business.category,
        color: business.categoryColor || '#71946e',
        count: 1,
      });
    });
    return [...categoryCounts.values()].sort((first, second) => second.count - first.count);
  }, [businesses]);
  const chooseLocation = (latitude: number, longitude: number) => {
    setOrigin({ latitude, longitude });
    setSelectingLocation(false);
    setGeoMessage('Lokasi pilihan tersimpan — kamu bisa geser pin untuk menyesuaikannya.');
  };
  const toggleLocationPicker = () => {
    setGeoMessage('');
    setSelectingLocation((current) => !current);
  };
  const findNearby = () => {
    setSelectingLocation(false);
    setGeoMessage('');
    if (!navigator.geolocation) {
      setGeoMessage('Browser ini belum mendukung lokasi.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setOrigin({ latitude: coords.latitude, longitude: coords.longitude });
        setGeoMessage('Lokasi aktif — hasil diurutkan dari yang terdekat.');
      },
      () => setGeoMessage('Izin lokasi belum diberikan. Peta tetap menampilkan area kampus.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <PageShell>
      <main>
        <section className="hero-section">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-dot" /> PETA RASA & CERITA LOKAL</div>
            <h1>Jajan dekat.<br /><span>Rasanya</span> <em>nyambung.</em></h1>
            <p>Temukan tempat makan, kedai kopi, laundry, dan banyak usaha lokal seru di sekitar kampusmu.</p>
            <div className="hero-search">
              <Search size={19} />
              <input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Lagi cari apa hari ini?" aria-label="Cari UMKM" />
              <button onClick={findNearby} title="Cari berdasarkan lokasi saya"><LocateFixed size={18} /><span>Terdekat</span></button>
            </div>
            {geoMessage && <div className="geo-message"><MapPin size={13} /> {geoMessage}</div>}
            <div className="hero-footnote"><span><span className="tiny-avatars">✦✦✦</span> 200+ usaha lokal</span><span>Lebih dekat, lebih bermakna <ArrowDownRight size={15} /></span></div>
          </div>
          <div className="hero-visual">
            <div className="hero-blob hero-blob-one" /><div className="hero-blob hero-blob-two" />
            <div className="hero-sun">✳</div>
            <div className="hero-card hero-card-main">
              <div className="hero-card-top"><span>YANG DEKAT, YANG HEBAT</span><span className="hero-live"><i /> LIVE</span></div>
              <div className="hero-illustration">
                <div className="illustration-window">☼</div>
                <div className="illustration-awning"><i /><i /><i /><i /><i /></div>
                <div className="illustration-store"><span className="store-sign">KEDAI<br />LOKAL</span><span className="store-door" /></div>
                <div className="illustration-plant">♧</div>
                <div className="illustration-spark spark-a">✦</div><div className="illustration-spark spark-b">✳</div>
              </div>
              <div className="hero-card-bottom"><div><b>Tempat kecil, cerita besar.</b><span>Temukan permata lokalmu hari ini</span></div><div className="hero-arrow"><ArrowUpRight size={18} /></div></div>
            </div>
            <div className="floating-badge badge-rating"><span>★</span><b>4.9</b><small>favorit lokal</small></div>
            <div className="floating-badge badge-near"><MapPin size={15} /><span>dekat banget!</span></div>
            <span className="hero-doodle">✳</span>
          </div>
        </section>

        <section className="category-section content-wrap">
          <div className="section-topline"><span>JELAJAHI SESUAI MOOD</span><span>{categories.length} kategori lokal</span></div>
          <div className="category-strip">
            <button onClick={() => setCategoryId(null)} className={`category-chip ${categoryId === null ? 'active' : ''}`}><span>✦</span> Semua</button>
            {categories.map((category) => (
              <button key={category.id} onClick={() => setCategoryId(categoryId === category.id ? null : category.id)} className={`category-chip ${categoryId === category.id ? 'active' : ''}`}>
                <span>{category.icon}</span>{category.name}
              </button>
            ))}
          </div>
        </section>

        {promotions.length > 0 && (
          <section className="promo-section content-wrap" id="promo">
            <div className="section-heading">
              <div><span className="eyebrow"><Sparkles size={14} /> PILIHAN LOKAL MINGGU INI</span><h2>Ada yang <em>spesial</em> buatmu.</h2></div>
              <Link to="/#promo" className="text-link">Semua promo <ArrowRight size={16} /></Link>
            </div>
            <div className="promo-grid">
              {promotions.slice(0, 3).map((promotion, index) => (
                <Link
                  to={`/umkm/${promotion.umkmId}`}
                  className={`promo-card promo-card-${index + 1}${promotion.image ? ' has-image' : ''}`}
                  key={promotion.id}
                >
                  {promotion.image && <img className="promo-card-image" src={mediaUrl(`/uploads/promotions/${promotion.image}`)} alt="" loading="lazy" />}
                  <div className="promo-card-content">
                    <div className="promo-card-head">
                      <span className="promo-card-label">{promotion.isSponsored ? 'PILIHAN PARTNER' : 'PROMO LOKAL'}</span>
                      {!promotion.image && <span className="promo-card-icon">{promotion.categoryIcon || '✦'}</span>}
                    </div>
                    <div className="promo-card-copy">
                      <h3>{promotion.title}</h3>
                      <p>{promotionTypeLabel(promotion.promotionType)} · {promotion.description || 'Temukan detail promo langsung dari mitra lokal.'}</p>
                    </div>
                    <span className="promo-card-business"><span>{promotion.businessName}</span><ArrowUpRight size={15} /></span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="explore-section content-wrap" id="jelajahi">
          <div className="section-heading explore-heading">
            <div><span className="eyebrow"><span className="eyebrow-dot" /> DIREKTORI UMKM</span><h2>Yang dekat, <em>selalu menarik.</em></h2><p>Tempat-tempat pilihan mahasiswa dan warga sekitar.</p></div>
            <div className="radius-control-group">
              <label className="radius-control"><SlidersHorizontal size={15} /><span>Radius</span><select value={radiusKm} onChange={(event) => setRadiusKm(Number(event.target.value))}><option value={1}>1 km</option><option value={3}>3 km</option><option value={5}>5 km</option><option value={10}>10 km</option></select></label>
              {!origin && <small className="radius-origin-hint" role="status">Pilih titik atau gunakan lokasimu agar hasil disaring dalam radius ini.</small>}
            </div>
          </div>
          <div className="explore-layout">
            <div className="business-list">
                {!loading && !error && businesses.length > 0 && <div className="business-results-heading">
                  <div><b>{businesses.length} usaha ditemukan</b><span>Menampilkan {Math.min(visibleBusinessCount, businesses.length)} dari {businesses.length}</span></div>
                  <span className="business-results-note">Pilih kartu untuk melihat detail</span>
                </div>}
              {loading && <div className="loading-panel"><span className="spinner" />Memuat usaha di sekitar...</div>}
              {!loading && error && <div className="error-panel"><b>Belum bisa memuat direktori</b><span>{error}</span><small>Pastikan backend berjalan dan database `findloc` sudah dimigrasikan.</small></div>}
              {!loading && !error && businesses.length === 0 && <div className="empty-panel"><span>🧭</span><b>Belum ada yang cocok.</b><p>Coba kategori atau kata kunci lain.</p></div>}
                {!loading && !error && visibleBusinesses.map((business, index) => <BusinessCard key={business.id} business={business} index={index} />)}
                {!loading && !error && businesses.length > visibleBusinessCount && <button className="business-load-more" type="button" onClick={() => setVisibleBusinessCount((count) => count + INITIAL_BUSINESS_COUNT)}>
                  Tampilkan {Math.min(INITIAL_BUSINESS_COUNT, businesses.length - visibleBusinessCount)} usaha lainnya <ArrowDownRight size={15} />
                </button>}
            </div>
              <div className="map-column">
                <div className="map-panel">
                  <div className="map-panel-head">
                    <div><span className="map-live-dot" /><b>{origin ? `Dalam radius ${radiusKm} km dari lokasi pilihanmu` : 'Peta sekitar kampus'}</b></div>
                    <button type="button" className={`map-pick-button ${selectingLocation ? 'active' : ''}`} onClick={toggleLocationPicker} aria-pressed={selectingLocation}>
                      <Crosshair size={14} /> {selectingLocation ? 'Batal memilih' : 'Pilih titik'}
                    </button>
                </div>
                  <MapContainer center={mapCenter} zoom={14} scrollWheelZoom={false} className={`findloc-map ${selectingLocation ? 'location-picking' : ''}`}>
                    <MapRecenter position={mapCenter} radiusKm={origin ? radiusKm : null} />
                    <MapLocationPicker enabled={selectingLocation} onSelect={chooseLocation} />
                    <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                    {origin && <Circle
                      center={[origin.latitude, origin.longitude]}
                      radius={radiusKm * 1000}
                      pathOptions={{ color: '#54795d', weight: 2, fillColor: '#96b77f', fillOpacity: 0.1, dashArray: '6 6', interactive: false }}
                    />}
                    {!loading && businesses.map((business) => (
                      Number.isFinite(Number(business.latitude)) && Number.isFinite(Number(business.longitude)) && (
                        <CircleMarker key={business.id} center={[Number(business.latitude), Number(business.longitude)]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: business.categoryColor || '#71946e', fillOpacity: 1 }}>
                          <Popup><Link to={`/umkm/${business.id}`} className="map-popup"><b>{business.categoryIcon} {business.name}</b><span>{business.category}</span></Link></Popup>
                        </CircleMarker>
                      )
                    ))}
                    {origin && (
                      <Marker
                        position={[origin.latitude, origin.longitude]}
                        icon={selectedLocationIcon}
                        draggable
                        eventHandlers={{
                          dragend: (event) => {
                            const point = (event.target as LeafletMarker).getLatLng();
                            chooseLocation(point.lat, point.lng);
                          },
                        }}
                      >
                        <Popup>
                          <div className="map-popup"><b>Lokasi pencarian</b><span>{origin.latitude.toFixed(6)}, {origin.longitude.toFixed(6)}</span><small>Geser pin untuk menyesuaikan titik.</small></div>
                        </Popup>
                      </Marker>
                    )}
                  </MapContainer>
                  {selectingLocation && <div className="map-pick-hint"><Crosshair size={15} /><span>Klik titik yang kamu inginkan di peta</span></div>}
                  <div className="map-foot">
                    <span><MapPin size={13} /> {loading ? 'Memuat usaha...' : origin ? `${businesses.length} lokasi dalam radius ${radiusKm} km` : `${businesses.length} lokasi usaha`}</span>
                    <div className="map-location-actions">
                      {origin && <span className="map-coordinates" title="Koordinat lokasi pencarian">{origin.latitude.toFixed(5)}, {origin.longitude.toFixed(5)}</span>}
                      <button type="button" onClick={findNearby}><LocateFixed size={14} /> Gunakan lokasiku</button>
                    </div>
                  </div>
                </div>
                <section className="map-legend-card" aria-label="Legenda peta">
                  <div className="map-legend-heading">
                    <div><span className="eyebrow">LEGENDA PETA</span><b>Warna titik mengikuti kategori</b></div>
                    <span>{mapLegend.length} kategori</span>
                  </div>
                  {mapLegend.length > 0 ? <div className="map-legend-list">
                    {mapLegend.slice(0, 4).map((category) => <span className="map-legend-item" key={category.name}>
                      <i style={{ backgroundColor: category.color }} />{category.name}<small>{category.count}</small>
                    </span>)}
                    {mapLegend.length > 4 && <span className="map-legend-more">+{mapLegend.length - 4} kategori lainnya</span>}
                  </div> : <p className="map-legend-empty">Kategori akan muncul setelah usaha ditemukan.</p>}
                  <p className="map-legend-help">Klik pin untuk membuka profil usaha. Gunakan “Pilih titik” untuk mencari area lain.</p>
                </section>
              </div>
            </div>
        </section>

        <section className="local-note content-wrap">
          <div className="local-note-symbol">↗</div><div><span>GERAK BARENG, TUMBUH BARENG</span><h2>Satu transaksi kecilmu,<br /><em>berarti besar buat mereka.</em></h2></div>
          <Link to="/auth" className="button button-dark">Jadi bagian dari Findloc <ArrowUpRight size={16} /></Link>
        </section>
      </main>
    </PageShell>
  );
}
