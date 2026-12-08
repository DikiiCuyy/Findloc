import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Banknote, BarChart3, Bell, Check, ChevronDown, MessageCircle,
  CircleDollarSign, Clock3, Grid2X2, ImagePlus, LayoutDashboard, LogOut, MapPin, Megaphone, Minus,
  Package, Pencil, Plus, Search, ShoppingBag, ShoppingBasket, ShoppingCart, Sparkles, Store, Upload, Users, WalletCards, X,
} from 'lucide-react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import type { LatLngExpression, Marker as LeafletMarker } from 'leaflet';
import { api, apiBlob, clearSession, formatRupiah, getSessionUser, mediaUrl } from './api';
import { PageShell } from './components';
import { promotionTypeLabel, promotionTypes } from './promotion-utils';
import type { CatalogItem, Sale, User } from './types';

type Tab = 'overview' | 'profile' | 'orders' | 'pos' | 'catalog' | 'promotions' | 'customers' | 'businesses' | 'users' | 'sales' | 'items' | 'premium';
interface OwnerBusiness {
  id: number;
  name: string;
  category: string;
  categoryId: number;
  description: string | null;
  verificationStatus: string;
  address: string;
  phone: string;
  openingHours: string;
  photo: string | null;
  priceMin: number;
  priceMax: number;
  longitude: number;
  latitude: number;
}
interface Category { id: number; name: string; icon: string }
interface Customer { id: number; name: string; email: string; phone: string | null; orderCount: number; spend: number }
interface Metrics { businesses: number; revenue: number; sales: number; activeOrders: number; views: number; users: number; pendingBusinesses: number; orderCount: number }
interface PremiumPlanInfo { id: number; planCode: '1_month' | '3_months'; amount: number; startsAt: string; expiresAt: string; promotionsUsed: number }
interface OwnerPremiumInfo {
  paymentInstructions: string;
  active: PremiumPlanInfo | null;
  scheduled: Omit<PremiumPlanInfo, 'promotionsUsed'> | null;
  pending: { id: number; planCode: '1_month' | '3_months'; amount: number; createdAt: string } | null;
  history: Array<{ id: number; planCode: string; amount: number; status: string; entitlementStatus: string; adminNote: string | null; createdAt: string; startsAt: string | null; expiresAt: string | null }>;
}
interface OwnerPromotion { id: number; title: string; description: string | null; promotionType: string; image: string | null; startDate: string; endDate: string }
interface AdminPremiumPayment {
  id: number; planCode: string; amount: number; status: string; entitlementStatus: string; adminNote: string | null;
  createdAt: string; reviewedAt: string | null; startsAt: string | null; expiresAt: string | null;
  umkmId: number; businessName: string; ownerName: string; proofUrl: string; proofAvailable: boolean;
}

const money = (value: unknown) => formatRupiah(Number(value || 0));
const dateText = (value: string) => new Date(value).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
function StatusBadge({ value }: { value: string }) {
  const labels: Record<string, string> = {
    pending: 'Menunggu', confirmed: 'Dikonfirmasi', preparing: 'Disiapkan', ready: 'Siap diambil',
    completed: 'Selesai', cancelled: 'Dibatalkan', verified: 'Terverifikasi', rejected: 'Ditolak',
    unpaid: 'Belum dibayar', paid: 'Lunas', refunded: 'Dikembalikan', approved: 'Disetujui',
    active: 'Aktif', scheduled: 'Terjadwal', expired: 'Kedaluwarsa',
  };
  return <span className={`status-badge status-${value}`}>{labels[value] || value}</span>;
}

function MetricCard({ label, value, hint, icon: Icon, tone }: {
  label: string; value: string; hint: string; icon: typeof Users; tone: string;
}) {
  return <article className={`metric-card ${tone}`}><div className="metric-card-top"><span>{label}</span><span className="metric-icon"><Icon size={19} /></span></div><b>{value}</b><small>{hint}</small></article>;
}

function TableEmpty({ text, colSpan = 8 }: { text: string; colSpan?: number }) {
  return <tr><td className="table-empty" colSpan={colSpan}>{text}</td></tr>;
}

function ProfileMapCenter({ position }: { position: LatLngExpression }) {
  const map = useMap();
  useEffect(() => {
    map.setView(position, map.getZoom());
  }, [map, position]);
  return null;
}

function ProfileMapClick({ onSelect }: { onSelect: (latitude: number, longitude: number) => void }) {
  useMapEvents({
    click(event) {
      onSelect(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

function BusinessLocationMap({ latitude, longitude, onSelect }: {
  latitude: number;
  longitude: number;
  onSelect: (latitude: number, longitude: number) => void;
}) {
  const position = useMemo<LatLngExpression>(() => [latitude, longitude], [latitude, longitude]);
  return <MapContainer center={position} zoom={14} scrollWheelZoom={false} className="business-location-map">
    <ProfileMapCenter position={position} />
    <ProfileMapClick onSelect={onSelect} />
    <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
    <Marker
      position={position}
      draggable
      eventHandlers={{
        dragend: (event) => {
          const point = (event.target as LeafletMarker).getLatLng();
          onSelect(point.lat, point.lng);
        },
      }}
    />
  </MapContainer>;
}

export default function DashboardPage() {
  const [user] = useState(() => getSessionUser());
  const [tab, setTab] = useState<Tab>('overview');
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [businesses, setBusinesses] = useState<OwnerBusiness[]>([]);
  const [selectedBusiness, setSelectedBusiness] = useState<number | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [promotions, setPromotions] = useState<OwnerPromotion[]>([]);
  const [premium, setPremium] = useState<OwnerPremiumInfo | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [adminBusinesses, setAdminBusinesses] = useState<Array<Record<string, unknown>>>([]);
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [adminSales, setAdminSales] = useState<Sale[]>([]);
  const [adminCatalog, setAdminCatalog] = useState<Array<Record<string, unknown>>>([]);
  const [adminPromotions, setAdminPromotions] = useState<Array<Record<string, unknown>>>([]);
  const [adminPremiumPayments, setAdminPremiumPayments] = useState<AdminPremiumPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [posQuantities, setPosQuantities] = useState<Record<number, number>>({});
  const [payMethod, setPayMethod] = useState<'cash' | 'qris'>('cash');
  const [posCustomer, setPosCustomer] = useState<number | ''>('');
  const [busy, setBusy] = useState(false);
  const [busyPromotionId, setBusyPromotionId] = useState<number | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const overview = await api<Metrics & { businesses?: OwnerBusiness[] }>('/dashboard/overview');
      setMetrics(overview);
      if (user.role === 'owner') {
        const [businessRows, saleRows, customerRows, categoryRows] = await Promise.all([
          api<OwnerBusiness[]>('/owner/business'),
          api<Sale[]>('/sales/owner'),
          api<Customer[]>('/owner/customers'),
          api<Category[]>('/categories'),
        ]);
        setBusinesses(businessRows);
        setSales(saleRows);
        setCustomers(customerRows);
        setCategories(categoryRows);
        setSelectedBusiness((current) => current ?? businessRows[0]?.id ?? null);
      } else if (user.role === 'admin') {
        const [businessRows, userRows, saleRows, catalogRows, promotionRows, premiumRows] = await Promise.all([
          api<Array<Record<string, unknown>>>('/admin/umkm'),
          api<Array<Record<string, unknown>>>('/admin/users'),
          api<Sale[]>('/admin/sales'),
          api<Array<Record<string, unknown>>>('/admin/catalog'),
          api<Array<Record<string, unknown>>>('/admin/promotions'),
          api<AdminPremiumPayment[]>('/admin/premium-payments'),
        ]);
        setAdminBusinesses(businessRows);
        setUsers(userRows);
        setAdminSales(saleRows);
        setAdminCatalog(catalogRows);
        setAdminPromotions(promotionRows);
        setAdminPremiumPayments(premiumRows);
      } else {
        const [saleRows, categoryRows] = await Promise.all([
          api<Sale[]>('/sales/mine'),
          api<Category[]>('/categories'),
        ]);
        setSales(saleRows);
        setCategories(categoryRows);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Data ruang kerja tidak dapat dimuat.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { void loadWorkspace(); }, [loadWorkspace]);

  const loadSelectedBusiness = useCallback(async () => {
    if (!selectedBusiness || user?.role !== 'owner') {
      setCatalog([]);
      setPromotions([]);
      setPremium(null);
      return;
    }
    setCatalog([]);
    setPromotions([]);
    setPremium(null);
    try {
      const [items, promos, premiumInfo] = await Promise.all([
      api<CatalogItem[]>(`/owner/business/${selectedBusiness}/catalog`),
        api<OwnerPromotion[]>(`/owner/business/${selectedBusiness}/promotions`),
        api<OwnerPremiumInfo>(`/owner/business/${selectedBusiness}/premium`),
      ]);
      setCatalog(items);
      setPromotions(promos);
      setPremium(premiumInfo);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Data promosi dan paket tidak dapat dimuat.');
    }
  }, [selectedBusiness, user?.role]);

  useEffect(() => { void loadSelectedBusiness(); }, [loadSelectedBusiness]);

  if (!user) return <Navigate to="/auth" replace />;
  const isOwner = user.role === 'owner';
  const isAdmin = user.role === 'admin';
  const title = isAdmin ? 'Ruang admin' : isOwner ? 'Ruang mitra' : 'Ruang pelanggan';
  const navItems: Array<{ key: Tab; label: string; icon: typeof Grid2X2 }> = isAdmin
    ? [
      { key: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
      { key: 'businesses', label: 'Data UMKM', icon: Store },
      { key: 'users', label: 'Pelanggan & akun', icon: Users },
      { key: 'sales', label: 'Transaksi', icon: WalletCards },
      { key: 'items', label: 'Katalog & promo', icon: Package },
      { key: 'premium', label: 'Paket premium', icon: Sparkles },
    ]
    : isOwner
      ? [
        { key: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
        { key: 'profile', label: 'Profil usaha', icon: Store },
        { key: 'orders', label: 'Pesanan', icon: ShoppingBasket },
        { key: 'pos', label: 'Kasir POS', icon: ShoppingCart },
        { key: 'catalog', label: 'Katalog', icon: Package },
        { key: 'promotions', label: 'Promosi', icon: Megaphone },
        { key: 'customers', label: 'Pelanggan', icon: Users },
      ]
      : [
        { key: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
        { key: 'orders', label: 'Pesanan saya', icon: ShoppingBag },
      ];

  const filteredBusinesses = adminBusinesses.filter((row) => String(row.name ?? '').toLowerCase().includes(search.toLowerCase()));
  const selectedProducts = catalog.filter((item) => item.name.toLowerCase().includes(search.toLowerCase()));
  const posLines = Object.entries(posQuantities).filter(([, quantity]) => quantity > 0).map(([id, quantity]) => {
    const item = catalog.find((row) => row.id === Number(id));
    return item ? { ...item, quantity } : null;
  }).filter((item): item is CatalogItem & { quantity: number } => item !== null);
  const posTotal = posLines.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const updateSaleStatus = async (sale: Sale, status: string) => {
    try {
      await api(`/sales/${sale.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setNotice(`Pesanan ${sale.code} diperbarui.`);
      await loadWorkspace();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Status pesanan gagal diperbarui.'); }
  };
  const updatePayment = async (sale: Sale, paymentStatus: 'paid' | 'refunded') => {
    try {
      await api(`/sales/${sale.id}/payment`, { method: 'PATCH', body: JSON.stringify({ paymentStatus }) });
      setNotice(`Status pembayaran ${sale.code} diperbarui.`);
      await loadWorkspace();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Status pembayaran gagal diperbarui.'); }
  };
  const reviewBusiness = async (id: number, status: 'verified' | 'rejected') => {
    const rejectNote = status === 'rejected' ? window.prompt('Alasan penolakan (opsional):') ?? '' : '';
    try {
      await api(`/admin/umkm/${id}/verification`, { method: 'PATCH', body: JSON.stringify({ status, rejectNote }) });
      setNotice('Status verifikasi usaha diperbarui.');
      await loadWorkspace();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Verifikasi gagal diperbarui.'); }
  };
  const setVisibility = async (id: number, hidden: boolean) => {
    try {
      await api(`/admin/umkm/${id}/visibility`, { method: 'PATCH', body: JSON.stringify({ hidden }) });
      await loadWorkspace();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Visibilitas usaha gagal diperbarui.'); }
  };
  const setPromotionHomepageVisibility = async (id: number, showOnHomepage: boolean) => {
    setBusyPromotionId(id);
    setError('');
    try {
      const result = await api<{ message: string }>(`/admin/promotions/${id}/homepage`, {
        method: 'PATCH',
        body: JSON.stringify({ showOnHomepage }),
      });
      setAdminPromotions((current) => current.map((promotion) =>
        Number(promotion.id) === id ? { ...promotion, showOnHomepage } : promotion,
      ));
      setNotice(result.message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Izin tampil promosi gagal diperbarui.');
    } finally {
      setBusyPromotionId(null);
    }
  };
  const reviewPremiumPayment = async (id: number, status: 'approved' | 'rejected') => {
    const adminNote = status === 'rejected' ? window.prompt('Alasan penolakan (opsional):') ?? '' : '';
    try {
      await api(`/admin/premium-payments/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status, adminNote }),
      });
      setNotice(status === 'approved' ? 'Paket premium disetujui dan masa aktif dijadwalkan.' : 'Pembayaran paket ditolak.');
      await loadWorkspace();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Tinjauan pembayaran gagal disimpan.'); }
  };
  const createPosSale = async () => {
    if (!selectedBusiness || !posLines.length) return;
    setBusy(true);
    try {
      const result = await api<{ saleCode: string }>('/sales', {
        method: 'POST',
        body: JSON.stringify({
          umkmId: selectedBusiness,
          channel: 'pos',
          paymentMethod: payMethod,
          customerId: posCustomer || null,
          items: posLines.map((item) => ({ itemId: item.id, quantity: item.quantity })),
        }),
      });
      setNotice(`Transaksi ${result.saleCode} berhasil dicatat.`);
      setPosQuantities({});
      setPosCustomer('');
      await loadWorkspace();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Transaksi POS gagal dibuat.'); }
    finally { setBusy(false); }
  };

  const selectedBusinessData = businesses.find((business) => business.id === selectedBusiness);

  return (
    <PageShell>
      <main className="workspace-page">
        <div className="workspace-wrap">
          <aside className="workspace-sidebar">
            <Link to="/" className="back-link workspace-back"><ArrowLeft size={15} /> Kembali ke Findloc</Link>
            <div className="workspace-user"><span>{user.name.slice(0, 1).toUpperCase()}</span><div><b>{user.name}</b><small>{isAdmin ? 'Administrator' : isOwner ? 'Mitra usaha' : 'Pelanggan lokal'}</small></div><ChevronDown size={15} /></div>
            <div className="sidebar-label">MENU UTAMA</div>
            <nav className="workspace-nav">{navItems.map(({ key, label, icon: Icon }) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => { setTab(key); setSearch(''); }}><Icon size={17} />{label}{key === 'orders' && isOwner && metrics?.activeOrders ? <span className="nav-count">{metrics.activeOrders}</span> : null}</button>)}{!isAdmin && <Link to="/messages" className="workspace-nav-link"><MessageCircle size={17} />Pesan</Link>}</nav>
            {isOwner && businesses.length > 0 && <div className="business-switcher"><div className="sidebar-label">USAHA AKTIF</div><select value={selectedBusiness ?? ''} onChange={(event) => setSelectedBusiness(Number(event.target.value))}>{businesses.map((business) => <option value={business.id} key={business.id}>{business.name}</option>)}</select></div>}
            <div className="sidebar-spacer" />
            <div className="sidebar-help"><Sparkles size={16} /><b>Butuh bantuan?</b><span>Tim Findloc siap bantu kamu.</span><a href="mailto:halo@findloc.id">Hubungi kami <ArrowUpRight size={13} /></a></div>
            <button className="sidebar-logout" onClick={() => { clearSession(); window.location.href = '/'; }}><LogOut size={16} /> Keluar akun</button>
          </aside>

          <section className="workspace-main">
            <div className="workspace-topbar"><div><span className="workspace-breadcrumb">{title} <span>/</span> {navItems.find((item) => item.key === tab)?.label}</span><h1>{tab === 'overview' ? `Halo, ${user.name.split(' ')[0]} 👋` : navItems.find((item) => item.key === tab)?.label}</h1></div><div className="workspace-top-actions"><span className="today-date"><Clock3 size={14} /> {new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })}</span><button className="icon-action" aria-label="Notifikasi"><Bell size={18} /><i /></button></div></div>
            {notice && <div className="notice-banner"><Check size={16} />{notice}<button onClick={() => setNotice('')}>Tutup</button></div>}
            {error && <div className="workspace-error"><span>{error}</span><button onClick={() => setError('')}>Tutup</button></div>}
            {loading ? <div className="loading-panel workspace-loading"><span className="spinner" />Memuat data ruang kerja...</div> : (
              <>
                {tab === 'overview' && <OverviewPanel user={user} metrics={metrics} sales={isAdmin ? adminSales : sales} businesses={businesses} onTab={setTab} />}
                {tab === 'profile' && isOwner && (selectedBusinessData
                  ? <BusinessProfilePanel business={selectedBusinessData} categories={categories} onBusinessUpdated={(updatedBusiness) => {
                    setBusinesses((current) => current.map((business) => business.id === updatedBusiness.id ? updatedBusiness : business));
                  }} />
                  : <BusinessCreateForm categories={categories} onCreated={loadWorkspace} onCategories={setCategories} />)}
                {tab === 'orders' && <OrdersPanel sales={sales} isOwner={isOwner} onStatus={updateSaleStatus} onPayment={updatePayment} />}
                {tab === 'pos' && isOwner && <section className="workspace-panel pos-panel">
                  {!selectedBusinessData ? <BusinessCreateForm categories={categories} onCreated={loadWorkspace} onCategories={setCategories} /> : selectedBusinessData.verificationStatus !== 'verified' ? <div className="pending-panel"><div>⏳</div><h2>Usahamu menunggu verifikasi.</h2><p>Kasir POS akan aktif setelah admin memverifikasi profil usaha.</p><StatusBadge value={selectedBusinessData.verificationStatus} /></div> : (
                    <div className="pos-layout">
                      <div className="pos-products"><div className="panel-title-row"><div><span className="eyebrow">TRANSAKSI LANGSUNG</span><h2>Kasir <em>lokal.</em></h2></div><label className="workspace-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari produk..." /></label></div>
                        <div className="pos-product-grid">{selectedProducts.map((item) => <button className="pos-product" key={item.id} onClick={() => setPosQuantities((current) => ({ ...current, [item.id]: (current[item.id] || 0) + 1 }))}><span className="pos-product-art">{item.photo ? <img src={mediaUrl(item.photo)} alt="" loading="lazy" /> : <span className="pos-product-icon">{selectedBusinessData.category === 'Kedai Kopi' ? '☕' : '✦'}</span>}</span><b>{item.name}</b><small>{formatRupiah(item.price)}</small><span className="pos-add"><Plus size={14} /></span></button>)}</div>
                        {!selectedProducts.length && <div className="empty-panel compact-empty">Belum ada produk di katalog. Tambahkan produk dulu.</div>}
                      </div>
                      <aside className="pos-receipt"><div className="receipt-head"><div><small>CHECKOUT</small><h3>{selectedBusinessData.name}</h3></div><span className="receipt-counter">{posLines.reduce((sum, item) => sum + item.quantity, 0)} item</span></div>
                        <div className="receipt-items">{posLines.map((item) => <div className="receipt-row" key={item.id}><div><b>{item.name}</b><small>{formatRupiah(item.price)} × {item.quantity}</small></div><span>{formatRupiah(item.price * item.quantity)}</span><button onClick={() => setPosQuantities((current) => ({ ...current, [item.id]: Math.max(0, (current[item.id] || 0) - 1) }))} aria-label="Kurangi jumlah"><Minus size={13} /></button></div>)}{!posLines.length && <p className="muted-copy">Pilih produk untuk memulai transaksi.</p>}</div>
                        <label className="select-field">Pelanggan <select value={posCustomer} onChange={(event) => setPosCustomer(event.target.value ? Number(event.target.value) : '')}><option value="">Pelanggan umum</option>{customers.map((customer) => <option value={customer.id} key={customer.id}>{customer.name}</option>)}</select></label>
                        <label className="select-field">Pembayaran <select value={payMethod} onChange={(event) => setPayMethod(event.target.value as 'cash' | 'qris')}><option value="cash">Tunai</option><option value="qris">QRIS (dicatat manual)</option></select></label>
                        <div className="pos-total"><span>Total pembayaran</span><b>{formatRupiah(posTotal)}</b></div><button className="button button-dark button-full" disabled={!posLines.length || busy} onClick={createPosSale}>{busy ? 'Menyimpan...' : 'Selesaikan transaksi'} <ArrowRight size={16} /></button>
                      </aside>
                    </div>
                  )}
                </section>}
                {tab === 'catalog' && isOwner && <CatalogPanel business={selectedBusinessData} catalog={catalog} refresh={loadWorkspace} categories={categories} onCategories={setCategories} />}
                {tab === 'promotions' && isOwner && <PromotionsPanel business={selectedBusinessData} promotions={promotions} premium={premium} refresh={loadSelectedBusiness} />}
                {tab === 'customers' && isOwner && <CustomersPanel customers={customers} />}
                {tab === 'businesses' && isAdmin && <AdminBusinesses rows={filteredBusinesses} search={search} setSearch={setSearch} review={reviewBusiness} setVisibility={setVisibility} />}
                {tab === 'users' && isAdmin && <UsersPanel users={users} search={search} setSearch={setSearch} />}
                {tab === 'sales' && isAdmin && <AdminSales sales={adminSales} />}
                {tab === 'items' && isAdmin && <AdminCatalog
                  items={adminCatalog}
                  promotions={adminPromotions}
                  busyPromotionId={busyPromotionId}
                  onPromotionHomepageVisibility={setPromotionHomepageVisibility}
                />}
                {tab === 'premium' && isAdmin && <AdminPremiumPanel payments={adminPremiumPayments} review={reviewPremiumPayment} />}
              </>
            )}
          </section>
        </div>
      </main>
    </PageShell>
  );
}

function OverviewPanel({ user, metrics, sales, businesses, onTab }: {
  user: User; metrics: Metrics | null; sales: Sale[]; businesses: OwnerBusiness[]; onTab: (tab: Tab) => void;
}) {
  const isAdmin = user.role === 'admin';
  const isOwner = user.role === 'owner';
  const ownRecent = sales.slice(0, 5);
  return (
    <div className="overview-content">
      <div className="overview-welcome"><div><span>{isAdmin ? 'PUSAT KENDALI FINDLOC' : isOwner ? 'HARI INI DI USAHAMU' : 'KOMUNITAS USAHA LOKAL'}</span><h2>{isAdmin ? 'Pantau gerak ekosistem lokal.' : isOwner ? 'Usahamu terus tumbuh.' : 'Semua ceritamu ada di sini.'}</h2><p>{isAdmin ? 'Satu ruang untuk mengelola UMKM, pelanggan, dan transaksi.' : isOwner ? 'Kelola pesanan, katalog, dan hubungan dengan pelangganmu.' : 'Cek pesanan terbaru dan temukan lagi usaha favoritmu.'}</p></div><div className="overview-decoration"><span>✳</span><small>{new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long' })}</small></div></div>
      <div className="metrics-grid">
        {isAdmin ? <>
          <MetricCard label="Total UMKM" value={String(metrics?.businesses ?? 0)} hint="Titik lokal terdaftar" icon={Store} tone="metric-sage" />
          <MetricCard label="Menunggu review" value={String(metrics?.pendingBusinesses ?? 0)} hint="Perlu verifikasi admin" icon={Clock3} tone="metric-peach" />
          <MetricCard label="Akun komunitas" value={String(metrics?.users ?? 0)} hint="Pelanggan & mitra" icon={Users} tone="metric-blue" />
          <MetricCard label="Total penjualan" value={money(metrics?.revenue)} hint={`${metrics?.sales ?? 0} transaksi tercatat`} icon={CircleDollarSign} tone="metric-lilac" />
        </> : isOwner ? <>
          <MetricCard label="Total penjualan" value={money(metrics?.revenue)} hint="Pembayaran tercatat lunas" icon={CircleDollarSign} tone="metric-sage" />
          <MetricCard label="Pesanan aktif" value={String(metrics?.activeOrders ?? 0)} hint="Butuh tindak lanjut" icon={ShoppingBag} tone="metric-peach" />
          <MetricCard label="Total transaksi" value={String(metrics?.sales ?? 0)} hint="Online & kasir POS" icon={BarChart3} tone="metric-blue" />
          <MetricCard label="Dilihat pelanggan" value={String(metrics?.views ?? 0)} hint="Kunjungan ke profil usaha" icon={MapPin} tone="metric-lilac" />
        </> : <>
          <MetricCard label="Total pesanan" value={String(metrics?.orderCount ?? 0)} hint="Semua transaksi kamu" icon={ShoppingBag} tone="metric-sage" />
          <MetricCard label="Pesanan aktif" value={String(metrics?.activeOrders ?? 0)} hint="Sedang disiapkan mitra" icon={Clock3} tone="metric-peach" />
          <MetricCard label="Temukan lokal" value="200+" hint="Usaha di sekitar kampus" icon={Store} tone="metric-blue" />
          <MetricCard label="Belanja berdampak" value="100%" hint="Dukung bisnis komunitas" icon={Sparkles} tone="metric-lilac" />
        </>}
      </div>

      <div className="overview-panels">
        <section className="workspace-panel recent-panel"><div className="panel-title-row"><div><span className="eyebrow">AKTIVITAS TERBARU</span><h3>{isAdmin ? 'Transaksi terbaru' : isOwner ? 'Pesanan masuk' : 'Pesanan saya'}</h3></div><button className="text-link" onClick={() => onTab(isAdmin ? 'sales' : 'orders')}>Lihat semua <ArrowRight size={15} /></button></div>
          {ownRecent.length ? <div className="recent-list">{ownRecent.map((sale) => <div className="recent-row" key={sale.id}><span className="recent-icon">{sale.channel === 'pos' ? <Banknote size={16} /> : <ShoppingBag size={16} />}</span><div><b>{sale.businessName}</b><small>{sale.code} · {dateText(sale.createdAt)}</small></div><div className="recent-value"><b>{money(sale.total)}</b><StatusBadge value={sale.status} /></div></div>)}</div> : <div className="table-empty">Belum ada transaksi yang tercatat.</div>}
        </section>
        <section className="workspace-panel snapshot-panel"><div className="panel-title-row"><div><span className="eyebrow">{isAdmin ? 'PENINJAUAN' : 'PROFIL USAHA'}</span><h3>{isAdmin ? 'Butuh perhatian' : isOwner ? 'Status mitra' : 'Mulai jelajah lokal'}</h3></div><span className="snapshot-mark">✦</span></div>
          {isAdmin ? <div className="snapshot-stat"><b>{metrics?.pendingBusinesses ?? 0}</b><span>usaha menunggu verifikasi</span><button className="button button-outline button-small" onClick={() => onTab('businesses')}>Tinjau data <ArrowRight size={14} /></button></div>
            : isOwner ? businesses.map((business) => <div className="business-status-row" key={business.id}><span className="business-status-icon"><Store size={17} /></span><div><b>{business.name}</b><small>{business.category}</small></div><StatusBadge value={business.verificationStatus} /></div>)
              : <div className="snapshot-stat customer-snapshot"><div>📍</div><b>Temukan cerita dekatmu.</b><span>Jelajahi tempat baru, lalu pesan langsung dari mitranya.</span><Link className="button button-dark button-small" to="/">Jelajahi sekarang <ArrowUpRight size={14} /></Link></div>}
        </section>
      </div>
    </div>
  );
}

function OrdersPanel({ sales, isOwner, onStatus, onPayment }: {
  sales: Sale[]; isOwner: boolean; onStatus: (sale: Sale, status: string) => void;
  onPayment: (sale: Sale, status: 'paid' | 'refunded') => void;
}) {
  return <section className="workspace-panel table-panel"><div className="panel-title-row"><div><span className="eyebrow">RINGKASAN PENJUALAN</span><h2>{isOwner ? 'Kelola pesanan.' : 'Riwayat pesanan.'}</h2></div><span className="catalog-count">{sales.length} transaksi</span></div>
    <div className="table-scroll"><table className="data-table"><thead><tr><th>Pesanan</th><th>{isOwner ? 'Pelanggan' : 'Usaha'}</th><th>Tanggal</th><th>Total</th><th>Status</th>{isOwner && <th>Aksi</th>}</tr></thead><tbody>
      {sales.length ? sales.map((sale) => <tr key={sale.id}><td><b>{sale.code}</b><small>{sale.channel === 'pos' ? 'Kasir POS' : 'Online'} · {sale.paymentMethod?.toUpperCase() || '—'}</small></td><td>{isOwner ? sale.customerName || 'Pelanggan umum' : sale.businessName}</td><td>{dateText(sale.createdAt)}</td><td><b>{money(sale.total)}</b><small><StatusBadge value={sale.paymentStatus || 'unpaid'} /></small></td><td><StatusBadge value={sale.status} /></td>{isOwner && <td><div className="table-actions">{sale.paymentStatus !== 'paid' && <button className="mini-action" onClick={() => onPayment(sale, 'paid')}>Tandai lunas</button>}{sale.status === 'pending' && <button className="mini-action action-green" onClick={() => onStatus(sale, 'confirmed')}>Terima</button>}{sale.status === 'confirmed' && <button className="mini-action action-green" onClick={() => onStatus(sale, 'preparing')}>Siapkan</button>}{sale.status === 'preparing' && <button className="mini-action action-green" onClick={() => onStatus(sale, 'ready')}>Siap diambil</button>}{sale.status === 'ready' && <button className="mini-action action-green" onClick={() => onStatus(sale, 'completed')}>Selesaikan</button>}</div></td>}</tr>) : <TableEmpty text="Belum ada transaksi yang tercatat." />}
    </tbody></table></div>
  </section>;
}

function BusinessCreateForm({ categories, onCreated, onCategories }: {
  categories: Category[]; onCreated: () => void; onCategories: (items: Category[]) => void;
}) {
  const [form, setForm] = useState({ name: '', categoryId: '', address: '', phone: '', openingHours: '', priceMin: '0', priceMax: '0', longitude: '106.1', latitude: '-2.07' });
  const [message, setMessage] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview('');
      return;
    }
    const previewUrl = URL.createObjectURL(photoFile);
    setPhotoPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [photoFile]);
  useEffect(() => {
    if (!categories.length) api<Category[]>('/categories').then(onCategories).catch((cause: Error) => setMessage(cause.message));
  }, [categories.length, onCategories]);
  const selectPhoto = (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setMessage('Gunakan foto JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setMessage('Ukuran foto profil maksimal 5 MB.');
      return;
    }
    setMessage('');
    setPhotoFile(file);
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage('');
    try {
      const business = {
        ...form,
        categoryId: Number(form.categoryId),
        priceMin: Number(form.priceMin),
        priceMax: Number(form.priceMax),
        longitude: Number(form.longitude),
        latitude: Number(form.latitude),
      };
      let body: FormData | string = JSON.stringify(business);
      if (photoFile) {
        const formData = new FormData();
        Object.entries(business).forEach(([key, value]) => formData.append(key, String(value)));
        formData.append('photo', photoFile);
        body = formData;
      }
      await api('/owner/business', {
        method: 'POST',
        body,
      });
      setMessage('Usaha dikirim untuk verifikasi admin.');
      onCreated();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Usaha gagal disimpan.');
    } finally {
      setSubmitting(false);
    }
  };
  return <section className="workspace-panel business-create"><span className="eyebrow">MULAI BERJUALAN DI FINDLOC</span><h2>Daftarkan <em>usahamu.</em></h2><p>Profil usaha akan ditinjau admin sebelum tampil di peta publik.</p>
    <form className="management-form" onSubmit={submit}><label>Nama usaha<input required minLength={2} maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><label>Kategori<select required value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}><option value="">Pilih kategori</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.icon} {category.name}</option>)}</select></label><label>Alamat<textarea required minLength={3} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></label><label>Telepon<input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label><label>Jam operasional<input value={form.openingHours} onChange={(event) => setForm({ ...form, openingHours: event.target.value })} placeholder="08.00–21.00" /></label><label>Rentang harga<input type="text" value={`${form.priceMin}–${form.priceMax}`} readOnly /><span className="inline-inputs"><input aria-label="Harga minimum" type="number" min="0" value={form.priceMin} onChange={(event) => setForm({ ...form, priceMin: event.target.value })} /><input aria-label="Harga maksimum" type="number" min="0" value={form.priceMax} onChange={(event) => setForm({ ...form, priceMax: event.target.value })} /></span></label><label>Koordinat — longitude<input required type="number" step="any" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} /></label><label>Koordinat — latitude<input required type="number" step="any" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} /></label><div className="business-create-photo"><input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => selectPhoto(event.target.files?.[0])} /><button className="business-photo-upload" type="button" onClick={() => photoInput.current?.click()} aria-label="Pilih foto profil usaha">{photoPreview ? <img src={photoPreview} alt="Pratinjau foto profil usaha" /> : <ImagePlus size={24} />}</button><div><b>Foto profil usaha <small>(opsional)</small></b><p>JPG, PNG, atau WebP hingga 5 MB. Foto akan tampil di katalog Findloc.</p><div className="business-photo-actions"><button type="button" className="button button-outline" onClick={() => photoInput.current?.click()}><Upload size={15} />{photoFile ? 'Ganti foto' : 'Pilih foto'}</button>{photoFile && <button type="button" className="button button-outline" onClick={() => { setPhotoFile(null); if (photoInput.current) photoInput.current.value = ''; }}><X size={15} />Hapus</button>}</div></div></div><button className="button button-dark" type="submit" disabled={submitting}>{submitting ? 'Menyimpan...' : 'Kirim untuk verifikasi'} <ArrowRight size={15} /></button>{message && <small className="form-message">{message}</small>}</form>
  </section>;
}

interface BusinessProfileForm {
  name: string;
  categoryId: string;
  description: string;
  address: string;
  phone: string;
  openingHours: string;
  priceMin: string;
  priceMax: string;
  longitude: string;
  latitude: string;
}

function businessProfileForm(business: OwnerBusiness): BusinessProfileForm {
  return {
    name: business.name,
    categoryId: String(business.categoryId),
    description: business.description ?? '',
    address: business.address,
    phone: business.phone,
    openingHours: business.openingHours,
    priceMin: String(business.priceMin),
    priceMax: String(business.priceMax),
    longitude: String(business.longitude),
    latitude: String(business.latitude),
  };
}

function BusinessProfilePanel({ business, categories, onBusinessUpdated }: {
  business: OwnerBusiness;
  categories: Category[];
  onBusinessUpdated: (business: OwnerBusiness) => void;
}) {
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [removePhoto, setRemovePhoto] = useState(false);
  const [message, setMessage] = useState('');
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [form, setForm] = useState(() => businessProfileForm(business));
  const [mapPoint, setMapPoint] = useState(() => ({
    latitude: Number(business.latitude),
    longitude: Number(business.longitude),
  }));
  const [profileMessage, setProfileMessage] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview('');
      return;
    }
    const previewUrl = URL.createObjectURL(photoFile);
    setPhotoPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [photoFile]);
  useEffect(() => {
    setForm(businessProfileForm(business));
    setMapPoint({ latitude: Number(business.latitude), longitude: Number(business.longitude) });
    setPhotoFile(null);
    setRemovePhoto(false);
    setMessage('');
    setProfileMessage('');
    if (photoInput.current) photoInput.current.value = '';
  }, [business.id]);

  const displayedPhoto = removePhoto ? null : photoPreview || mediaUrl(business.photo);
  const selectPhoto = (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setMessage('Gunakan foto JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setMessage('Ukuran foto profil maksimal 5 MB.');
      return;
    }
    setMessage('');
    setRemovePhoto(false);
    setPhotoFile(file);
  };
  const savePhoto = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingPhoto || (!photoFile && !removePhoto)) return;
    setSavingPhoto(true);
    setMessage('');
    try {
      const body = new FormData();
      if (photoFile) body.append('photo', photoFile);
      else body.append('removePhoto', 'true');
      const result = await api<{ photo: string | null }>(`/owner/business/${business.id}/profile-photo`, { method: 'PATCH', body });
      onBusinessUpdated({ ...business, photo: result.photo });
      setPhotoFile(null);
      setRemovePhoto(false);
      if (photoInput.current) photoInput.current.value = '';
      setMessage(result.photo ? 'Foto profil berhasil diperbarui.' : 'Foto profil berhasil dihapus.');
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Foto profil gagal diperbarui.');
    } finally {
      setSavingPhoto(false);
    }
  };
  const selectMapPoint = (latitude: number, longitude: number) => {
    setMapPoint({ latitude, longitude });
    setForm((current) => ({
      ...current,
      latitude: latitude.toFixed(6),
      longitude: longitude.toFixed(6),
    }));
    setProfileMessage('');
  };
  const syncCoordinatesToMap = () => {
    if (!form.latitude.trim() || !form.longitude.trim()) return;
    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);
    if (
      Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
      Number.isFinite(longitude) && longitude >= -180 && longitude <= 180
    ) {
      setMapPoint({ latitude, longitude });
    }
  };
  const resetProfileForm = () => {
    setForm(businessProfileForm(business));
    setMapPoint({ latitude: Number(business.latitude), longitude: Number(business.longitude) });
    setProfileMessage('');
  };
  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingProfile) return;
    const priceMin = Number(form.priceMin);
    const priceMax = Number(form.priceMax);
    if (priceMax < priceMin) {
      setProfileMessage('Harga maksimum harus sama dengan atau lebih besar dari harga minimum.');
      return;
    }
    setSavingProfile(true);
    setProfileMessage('');
    try {
      const result = await api<{ business: OwnerBusiness }>(`/owner/business/${business.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...form,
          categoryId: Number(form.categoryId),
          priceMin,
          priceMax,
          longitude: Number(form.longitude),
          latitude: Number(form.latitude),
        }),
      });
      onBusinessUpdated(result.business);
      setForm(businessProfileForm(result.business));
      setMapPoint({ latitude: Number(result.business.latitude), longitude: Number(result.business.longitude) });
      setProfileMessage('Profil usaha berhasil diperbarui.');
    } catch (cause) {
      setProfileMessage(cause instanceof Error ? cause.message : 'Profil usaha gagal diperbarui.');
    } finally {
      setSavingProfile(false);
    }
  };

  return <section className="workspace-panel business-profile-panel">
    <span className="eyebrow">IDENTITAS TOKO</span><h2>Profil <em>usahamu.</em></h2>
    <p>Perbarui informasi dan titik lokasi agar pelanggan menemukan usahamu dengan tepat.</p>
    <form className="business-profile-editor" onSubmit={savePhoto}>
      <div className="business-profile-preview">
        {displayedPhoto ? <img src={displayedPhoto} alt={`Foto profil ${business.name}`} /> : <Store size={38} />}
      </div>
      <div className="business-profile-info">
        <b>{business.name}</b><span>{business.category}</span>
        <small>Foto JPG, PNG, atau WebP hingga 5 MB.</small>
        <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => selectPhoto(event.target.files?.[0])} />
        <div className="business-photo-actions">
          <button type="button" className="button button-outline" onClick={() => photoInput.current?.click()}><Upload size={15} />{business.photo || photoFile ? 'Pilih foto lain' : 'Unggah foto'}</button>
          {(business.photo || photoFile) && !removePhoto && <button type="button" className="button button-outline" onClick={() => { setPhotoFile(null); setRemovePhoto(true); if (photoInput.current) photoInput.current.value = ''; }}><X size={15} />Hapus foto</button>}
        </div>
        {removePhoto && <small className="profile-removal-note">Foto akan dihapus setelah disimpan.</small>}
        {message && <small className="form-message">{message}</small>}
        <button className="button button-dark" type="submit" disabled={savingPhoto || (!photoFile && !removePhoto)}>{savingPhoto ? 'Menyimpan...' : 'Simpan foto'} <ArrowRight size={15} /></button>
      </div>
    </form>
    <div className="business-profile-fields">
      <div className="business-profile-fields-heading"><h3>Informasi usaha</h3><span>Status terverifikasi tetap dipertahankan</span></div>
      <form className="management-form" onSubmit={saveProfile}>
        <label>Nama usaha<input required minLength={2} maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label>Kategori<select required value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}><option value="">Pilih kategori</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.icon} {category.name}</option>)}</select></label>
        <label className="business-description-field">Deskripsi<textarea maxLength={5000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Ceritakan produk atau layanan usahamu." /></label>
        <label className="business-address-field">Alamat<textarea required minLength={3} maxLength={255} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></label>
        <label>Telepon<input maxLength={20} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
        <label>Jam operasional<input maxLength={120} value={form.openingHours} onChange={(event) => setForm({ ...form, openingHours: event.target.value })} placeholder="08.00–21.00" /></label>
        <label>Rentang harga<span className="inline-inputs"><input aria-label="Harga minimum" type="number" min="0" step="1" required value={form.priceMin} onChange={(event) => setForm({ ...form, priceMin: event.target.value })} /><input aria-label="Harga maksimum" type="number" min="0" step="1" required value={form.priceMax} onChange={(event) => setForm({ ...form, priceMax: event.target.value })} /></span></label>
        <div className="business-location-field">
          <div className="business-location-heading"><b>Lokasi usaha</b><small>Klik peta untuk memilih titik atau geser pin ke lokasi yang tepat.</small></div>
          <BusinessLocationMap latitude={mapPoint.latitude} longitude={mapPoint.longitude} onSelect={selectMapPoint} />
          <div className="business-coordinate-fields">
            <label>Latitude<input required type="number" min="-90" max="90" step="any" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} onBlur={syncCoordinatesToMap} /></label>
            <label>Longitude<input required type="number" min="-180" max="180" step="any" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} onBlur={syncCoordinatesToMap} /></label>
          </div>
        </div>
        {profileMessage && <small className="form-message business-profile-message" role="status">{profileMessage}</small>}
        <div className="business-profile-actions">
          <button type="button" className="button button-outline" onClick={resetProfileForm} disabled={savingProfile}>Batalkan</button>
          <button className="button button-dark" type="submit" disabled={savingProfile}>{savingProfile ? 'Menyimpan...' : 'Simpan profil'} <ArrowRight size={15} /></button>
        </div>
      </form>
    </div>
  </section>;
}

function CatalogPanel({ business, catalog, refresh, categories, onCategories }: {
  business?: OwnerBusiness; catalog: CatalogItem[]; refresh: () => void; categories: Category[];
  onCategories: (items: Category[]) => void;
}) {
  const [form, setForm] = useState({ name: '', description: '', price: '' });
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [editForm, setEditForm] = useState({ name: '', description: '', price: '' });
  const [editPhotoFile, setEditPhotoFile] = useState<File | null>(null);
  const [editPhotoPreview, setEditPhotoPreview] = useState('');
  const [editMessage, setEditMessage] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const editPhotoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview('');
      return;
    }
    const previewUrl = URL.createObjectURL(photoFile);
    setPhotoPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [photoFile]);

  useEffect(() => {
    if (!editPhotoFile) {
      setEditPhotoPreview('');
      return;
    }
    const previewUrl = URL.createObjectURL(editPhotoFile);
    setEditPhotoPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [editPhotoFile]);

  const photoCount = catalog.filter((item) => item.photo).length;
  const averagePrice = catalog.length
    ? Math.round(catalog.reduce((sum, item) => sum + item.price, 0) / catalog.length)
    : 0;
  const visibleItems = catalog.filter((item) =>
    `${item.name} ${item.description ?? ''}`.toLowerCase().includes(catalogSearch.trim().toLowerCase()),
  );
  const displayedEditPhoto = editPhotoFile ? editPhotoPreview : mediaUrl(editingItem?.photo);

  const openEdit = (item: CatalogItem) => {
    setEditingItem(item);
    setEditForm({ name: item.name, description: item.description ?? '', price: String(item.price) });
    setEditPhotoFile(null);
    if (editPhotoInput.current) editPhotoInput.current.value = '';
    setEditMessage('');
  };
  const closeEdit = () => {
    setEditingItem(null);
    setEditPhotoFile(null);
    if (editPhotoInput.current) editPhotoInput.current.value = '';
  };

  const addProduct = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!business || submitting) return;
    setSubmitting(true);
    setMessage('');
    try {
      const body = new FormData();
      body.append('name', form.name.trim());
      body.append('description', form.description.trim());
      body.append('price', form.price);
      if (photoFile) body.append('photo', photoFile);
      await api(`/owner/business/${business.id}/catalog`, { method: 'POST', body });
      setForm({ name: '', description: '', price: '' });
      setPhotoFile(null);
      if (photoInput.current) photoInput.current.value = '';
      setMessage('Produk berhasil ditambahkan ke katalog.');
      await refresh();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Produk gagal ditambahkan.');
    } finally {
      setSubmitting(false);
    }
  };
  const removeProduct = async (id: number) => {
    setMessage('');
    try {
      await api(`/owner/catalog/${id}`, { method: 'DELETE' });
      setMessage('Produk dihapus dari katalog.');
      await refresh();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Produk gagal dihapus.');
    }
  };
  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingItem || savingEdit) return;
    setSavingEdit(true);
    setEditMessage('');
    try {
      const body = new FormData();
      body.append('name', editForm.name.trim());
      body.append('description', editForm.description.trim());
      body.append('price', editForm.price);
      if (editPhotoFile) body.append('photo', editPhotoFile);
      await api(`/owner/catalog/${editingItem.id}`, { method: 'PATCH', body });
      closeEdit();
      setMessage('Perubahan produk berhasil disimpan.');
      await refresh();
    } catch (cause) {
      setEditMessage(cause instanceof Error ? cause.message : 'Produk gagal diperbarui.');
    } finally {
      setSavingEdit(false);
    }
  };
  return <section className="workspace-panel table-panel catalog-panel">
    <div className="panel-title-row">
      <div><span className="eyebrow">MENU DAN BARANG</span><h2>Kelola <em>katalog.</em></h2></div>
      <span className="catalog-count">{catalog.length} produk</span>
    </div>
    {!business ? <BusinessCreateForm categories={categories} onCreated={refresh} onCategories={onCategories} /> : <>
      <div className="catalog-summary-grid">
        <article><span><Package size={15} /> Produk tersimpan</span><b>{catalog.length}</b><small>Semua barang yang kamu jual</small></article>
        <article><span><ImagePlus size={15} /> Sudah ada foto</span><b>{photoCount}</b><small>Dari {catalog.length} produk</small></article>
        <article><span><CircleDollarSign size={15} /> Harga rata-rata</span><b>{money(averagePrice)}</b><small>Per produk di katalog</small></article>
      </div>

      <form className="catalog-create-card" onSubmit={addProduct}>
        <div className="catalog-create-heading">
          <div><span className="eyebrow">TAMBAH BARANG</span><h3>Produk baru <em>untuk pelanggan.</em></h3></div>
          <span className="catalog-photo-limit">JPG, PNG, WebP · maks. 5 MB</span>
        </div>
        <div className="catalog-create-grid">
          <div className="catalog-photo-column">
            <button type="button" className={`catalog-photo-upload ${photoPreview ? 'has-photo' : ''}`} onClick={() => photoInput.current?.click()} aria-label={photoPreview ? 'Ganti foto produk' : 'Unggah foto produk'}>
              {photoPreview ? <img src={photoPreview} alt="Pratinjau produk" /> : <span><ImagePlus size={25} /><b>Unggah foto</b><small>Foto produk opsional</small></span>}
              <span className="catalog-photo-action"><Upload size={13} /> {photoPreview ? 'Ganti foto' : 'Pilih foto'}</span>
            </button>
            <input ref={photoInput} className="catalog-photo-input" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Pilih foto produk" onChange={(event) => {
              const file = event.currentTarget.files?.[0] ?? null;
              if (file && file.size > 5 * 1024 * 1024) {
                setMessage('Ukuran foto maksimal 5 MB.');
                event.currentTarget.value = '';
                return;
              }
              if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
                setMessage('Gunakan foto JPG, PNG, atau WebP.');
                event.currentTarget.value = '';
                return;
              }
              setMessage('');
              setPhotoFile(file);
            }} />
            {photoPreview && <button type="button" className="catalog-photo-remove" onClick={() => {
              setPhotoFile(null);
              if (photoInput.current) photoInput.current.value = '';
            }}><X size={13} /> Hapus foto</button>}
          </div>
          <div className="catalog-create-fields">
            <label>Nama produk<input required minLength={2} maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Contoh: Es kopi gula aren" /></label>
            <label>Deskripsi singkat<textarea maxLength={255} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Jelaskan rasa, ukuran, atau keunggulan produk" rows={3} /></label>
            <div className="catalog-create-actions">
              <label>Harga jual (Rp)<input required type="number" min="0" step="1" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} placeholder="Contoh: 15000" /></label>
              <button className="button button-dark" type="submit" disabled={submitting}>{submitting ? 'Menyimpan...' : <><Plus size={15} /> Tambah produk</>}</button>
            </div>
          </div>
        </div>
        {message && <small className="form-message">{message}</small>}
      </form>

      <div className="catalog-product-toolbar">
        <div><span className="eyebrow">DAFTAR PRODUK</span><b>{visibleItems.length} dari {catalog.length} produk</b></div>
        <label className="workspace-search"><Search size={15} /><input value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} placeholder="Cari nama atau deskripsi..." /></label>
      </div>
      <div className="table-scroll"><table className="data-table catalog-data-table"><thead><tr><th>Foto</th><th>Produk</th><th>Deskripsi</th><th>Harga</th><th>Aksi</th></tr></thead><tbody>
        {visibleItems.length ? visibleItems.map((item) => <tr key={item.id}>
          <td><div className="catalog-product-thumb">{item.photo ? <img src={mediaUrl(item.photo)} alt={`Foto ${item.name}`} loading="lazy" /> : <ImagePlus size={18} />}</div></td>
          <td><b>{item.name}</b></td><td>{item.description || '—'}</td><td><b>{money(item.price)}</b></td>
          <td><div className="table-actions"><button className="mini-action action-green" type="button" onClick={() => openEdit(item)} aria-label={`Edit ${item.name}`}><Pencil size={12} /> Edit</button><button className="mini-action action-red" type="button" onClick={() => removeProduct(item.id)}>Hapus</button></div></td>
        </tr>) : <TableEmpty colSpan={5} text={catalog.length ? 'Produk tidak ditemukan. Coba kata kunci lain.' : 'Katalog masih kosong. Tambahkan produk pertamamu.'} />}
      </tbody></table></div>
      {editingItem && <div className="catalog-edit-backdrop" onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          closeEdit();
        }
      }}>
        <section className="catalog-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="catalog-edit-title">
          <div className="catalog-edit-heading">
            <div><span className="eyebrow">PERBARUI KATALOG</span><h3 id="catalog-edit-title">Edit <em>{editingItem.name}</em></h3></div>
            <button type="button" className="catalog-edit-close" onClick={closeEdit} aria-label="Tutup form edit"><X size={18} /></button>
          </div>
          <form className="catalog-edit-form" onSubmit={saveEdit}>
            <div className="catalog-edit-photo">
              <div className="catalog-edit-preview">{displayedEditPhoto ? <img src={displayedEditPhoto} alt={`Foto ${editingItem.name}`} /> : <ImagePlus size={27} />}</div>
              <input ref={editPhotoInput} className="catalog-photo-input" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Pilih foto pengganti" onChange={(event) => {
                const file = event.currentTarget.files?.[0] ?? null;
                if (file && file.size > 5 * 1024 * 1024) {
                  setEditMessage('Ukuran foto maksimal 5 MB.');
                  event.currentTarget.value = '';
                  return;
                }
                if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
                  setEditMessage('Gunakan foto JPG, PNG, atau WebP.');
                  event.currentTarget.value = '';
                  return;
                }
                setEditMessage('');
                setEditPhotoFile(file);
              }} />
              <button type="button" className="button button-outline button-small" onClick={() => editPhotoInput.current?.click()}><Upload size={13} /> {editingItem.photo ? 'Ganti foto' : 'Unggah foto'}</button>
              <small>JPG, PNG, atau WebP hingga 5 MB. Foto saat ini tetap dipakai jika tidak diganti.</small>
            </div>
            <div className="catalog-create-fields">
              <label>Nama produk<input required minLength={2} maxLength={120} value={editForm.name} onChange={(event) => setEditForm({ ...editForm, name: event.target.value })} /></label>
              <label>Deskripsi singkat<textarea maxLength={255} rows={4} value={editForm.description} onChange={(event) => setEditForm({ ...editForm, description: event.target.value })} /></label>
              <label>Harga jual (Rp)<input required type="number" min="0" step="1" value={editForm.price} onChange={(event) => setEditForm({ ...editForm, price: event.target.value })} /></label>
              {editMessage && <small className="form-message">{editMessage}</small>}
              <div className="catalog-edit-actions">
                <button type="button" className="button button-outline" onClick={closeEdit}>Batal</button>
                <button type="submit" className="button button-dark" disabled={savingEdit}>{savingEdit ? 'Menyimpan...' : 'Simpan perubahan'}</button>
              </div>
            </div>
          </form>
        </section>
      </div>}
    </>}
  </section>;
}

function PromotionsPanel({ business, promotions, premium, refresh }: {
  business?: OwnerBusiness; promotions: OwnerPromotion[]; premium: OwnerPremiumInfo | null; refresh: () => Promise<void>;
}) {
  const [planCode, setPlanCode] = useState<'1_month' | '3_months'>('1_month');
  const [proof, setProof] = useState<File | null>(null);
  const [image, setImage] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [form, setForm] = useState({
    title: '',
    description: '',
    promotionType: 'discount',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  });
  const active = premium?.active ?? null;
  const epicUsed = active?.planCode === '1_month' && active.promotionsUsed >= 1;
  const currentPlanName = (code: string) => code === '1_month' ? 'Epic' : 'Mythic';
  useEffect(() => {
    if (!active) return;
    const minDate = active.startsAt.slice(0, 10);
    const maxDate = active.expiresAt.slice(0, 10);
    setForm((current) => ({
      ...current,
      startDate: current.startDate < minDate ? minDate : current.startDate,
      endDate: current.endDate > maxDate ? maxDate : current.endDate,
    }));
  }, [active?.id, active?.startsAt, active?.expiresAt]);

  const submitPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!business || !proof) return;
    setBusy(true);
    setMessage('');
    const body = new FormData();
    body.append('planCode', planCode);
    body.append('proof', proof);
    try {
      await api(`/owner/business/${business.id}/premium-payments`, { method: 'POST', body });
      setProof(null);
      setMessage('Bukti pembayaran terkirim. Paket aktif setelah admin memverifikasi pembayaran.');
      await refresh();
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : 'Pembayaran paket gagal dikirim.'); }
    finally { setBusy(false); }
  };

  const addPromotion = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!business || !active) return;
    setBusy(true);
    setMessage('');
    const body = new FormData();
    body.append('title', form.title);
    body.append('description', form.description);
    body.append('promotionType', form.promotionType);
    body.append('startDate', form.startDate);
    body.append('endDate', form.endDate);
    if (image) body.append('image', image);
    try {
      await api(`/owner/business/${business.id}/promotions`, { method: 'POST', body });
      setForm((current) => ({ ...current, title: '', description: '' }));
      setImage(null);
      setMessage('Promosi ditambahkan.');
      await refresh();
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : 'Promosi gagal ditambahkan.'); }
    finally { setBusy(false); }
  };

  const deletePromotion = async (id: number) => {
    try {
      await api(`/owner/promotions/${id}`, { method: 'DELETE' });
      setMessage(active?.planCode === '1_month' ? 'Promosi dihapus. Kuota posting Epic tidak dapat dipakai ulang.' : 'Promosi dihapus.');
      await refresh();
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : 'Promosi gagal dihapus.'); }
  };

  if (!business) {
    return <section className="workspace-panel table-panel"><div className="empty-panel"><b>Tambahkan usaha terlebih dahulu.</b><p>Paket premium dan promosi tersedia setelah profil UMKM dibuat.</p></div></section>;
  }

  return <div className="premium-owner-layout">
    <section className="workspace-panel premium-plan-panel">
      <div className="panel-title-row"><div><span className="eyebrow">PROMOSI BERBAYAR</span><h2>Paket <em>premium.</em></h2></div></div>
      <p className="premium-intro">Paket berlaku untuk <b>{business.name}</b>. Masa aktif dimulai setelah pembayaran disetujui admin.</p>
      {active ? <div className="premium-state premium-active">
        <div><span className="eyebrow">PAKET AKTIF</span><h3>{currentPlanName(active.planCode)}</h3><p>Berlaku sampai {dateText(active.expiresAt)}{active.planCode === '1_month' ? ` · ${Math.max(0, 1 - active.promotionsUsed)} posting tersisa` : ' · beberapa jenis promosi + gambar'}</p></div>
        <StatusBadge value="approved" />
      </div> : <div className="premium-state"><div><span className="eyebrow">{premium?.scheduled ? 'PAKET BERIKUTNYA' : 'BELUM BERLANGGANAN'}</span><h3>{premium?.scheduled ? currentPlanName(premium.scheduled.planCode) : 'Aktifkan promosi'}</h3><p>{premium?.scheduled ? `Mulai ${dateText(premium.scheduled.startsAt)} dan berakhir ${dateText(premium.scheduled.expiresAt)}.` : 'Pilih paket untuk mulai membuat promosi.'}</p></div></div>}
      {active && premium?.scheduled && <div className="premium-pending-note"><Clock3 size={16} /><span>Paket {currentPlanName(premium.scheduled.planCode)} berikutnya mulai {dateText(premium.scheduled.startsAt)} setelah paket aktif berakhir.</span></div>}
      {premium?.pending && <div className="premium-pending-note"><Clock3 size={16} /><span>Pembayaran {currentPlanName(premium.pending.planCode)} sedang menunggu verifikasi admin.</span></div>}
      <div className="premium-packages">
        <button type="button" className={`premium-package ${planCode === '1_month' ? 'selected' : ''}`} onClick={() => setPlanCode('1_month')}>
          <span>EPIC · 1 BULAN</span><b>Rp20.000</b><small>Satu posting promosi, tanpa gambar</small>
        </button>
        <button type="button" className={`premium-package ${planCode === '3_months' ? 'selected' : ''}`} onClick={() => setPlanCode('3_months')}>
          <span>MYTHIC · 3 BULAN</span><b>Rp50.000</b><small>Multi-jenis promosi + unggah gambar</small>
        </button>
      </div>
      <div className="payment-instructions">
        <b>QRIS ShopeePay untuk pembayaran premium</b>
        <p>Pilih paket di atas, pindai QRIS ini, lalu bayar sesuai nominal paket sebelum mengunggah bukti pembayaran.</p>
        <a className="premium-qris-link" href="/premium-qris.jpeg" download="findloc-premium-qris.jpeg">
          <img src="/premium-qris.jpeg" alt="QRIS ShopeePay untuk pembayaran paket premium Findloc" />
          <span>Unduh QRIS jika membuka Findloc di perangkat yang sama</span>
        </a>
        {premium?.paymentInstructions && <p className="payment-extra-note">{premium.paymentInstructions}</p>}
      </div>
      <form className="premium-payment-form" onSubmit={submitPayment}>
        <label className="upload-field"><Upload size={15} /> Bukti bayar (JPG, PNG, WebP · maks. 5 MB)
          <input type="file" accept="image/jpeg,image/png,image/webp" required onChange={(event) => setProof(event.target.files?.[0] ?? null)} />
        </label>
        {proof && <small className="premium-file-name">{proof.name}</small>}
        <button className="button button-dark button-small" disabled={busy || !proof || Boolean(premium?.pending)}><CircleDollarSign size={15} />{busy ? 'Mengirim...' : 'Kirim bukti pembayaran'}</button>
      </form>
      {message && <small className="form-message">{message}</small>}
      {premium?.history.length ? <div className="premium-history"><b>Riwayat paket</b>{premium.history.slice(0, 4).map((payment) => (
        <div key={payment.id}><span>{currentPlanName(payment.planCode)} · {dateText(payment.createdAt)}</span><StatusBadge value={payment.entitlementStatus === 'expired' || payment.entitlementStatus === 'scheduled' || payment.entitlementStatus === 'active' ? payment.entitlementStatus : payment.status} />{payment.startsAt && payment.expiresAt && <small>{dateText(payment.startsAt)} — {dateText(payment.expiresAt)}</small>}{payment.adminNote && <small>{payment.adminNote}</small>}</div>
      ))}</div> : null}
    </section>

    <section className="workspace-panel table-panel premium-promo-panel">
      <div className="panel-title-row"><div><span className="eyebrow">KAMPANYE USAHA</span><h2>Kelola <em>promosi.</em></h2></div><span className="catalog-count">{promotions.length} promosi</span></div>
      {active && !epicUsed ? <form className="promotion-form premium-promotion-form" onSubmit={addPromotion}>
        <input required minLength={3} maxLength={120} placeholder="Judul promosi" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
        <select aria-label="Jenis promosi" value={form.promotionType} onChange={(event) => setForm({ ...form, promotionType: event.target.value })}>
          {promotionTypes.map((type) => <option value={type.value} key={type.value}>{type.label}</option>)}
        </select>
        <input maxLength={500} placeholder="Deskripsi promo" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
        <label>Mulai<input type="date" required min={active.startsAt.slice(0, 10)} max={active.expiresAt.slice(0, 10)} value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} /></label>
        <label>Sampai<input type="date" required min={form.startDate} max={active.expiresAt.slice(0, 10)} value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} /></label>
        {active.planCode === '3_months' && <label className="premium-image-upload"><ImagePlus size={15} /> Gambar promosi (opsional, maks. 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setImage(event.target.files?.[0] ?? null)} /></label>}
        <button className="button button-dark button-small" disabled={busy}><Plus size={14} />{busy ? 'Menyimpan...' : 'Buat promosi'}</button>
      </form> : <div className="premium-lock-note"><Sparkles size={17} /><span>{active ? 'Kuota posting Epic sudah terpakai. Paket Mythic membuka banyak promosi dan unggah gambar.' : 'Promosi terkunci sampai paket premium disetujui admin dan mulai aktif.'}</span></div>}
      {message && <small className="form-message">{message}</small>}
      <div className="promotion-manage-list">{promotions.map((promo) => <div className="promotion-manage-card" key={promo.id}>
        {promo.image ? <img className="promotion-manage-image" src={mediaUrl(`/uploads/promotions/${promo.image}`)} alt="" /> : <span className="promotion-manage-icon"><Megaphone size={18} /></span>}
        <div><b>{promo.title}</b><small>{promotionTypeLabel(promo.promotionType)} · {dateText(promo.startDate)} — {dateText(promo.endDate)}</small></div>
        <button className="mini-action action-red" onClick={() => void deletePromotion(promo.id)}>Hapus</button>
      </div>)}{!promotions.length && <div className="table-empty">Belum ada promosi untuk usaha ini.</div>}</div>
    </section>
  </div>;
}

function AdminPremiumPanel({ payments, review }: {
  payments: AdminPremiumPayment[];
  review: (id: number, status: 'approved' | 'rejected') => void;
}) {
  const [proof, setProof] = useState<{ id: number; url: string } | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => () => { if (proof) URL.revokeObjectURL(proof.url); }, [proof]);
  const showProof = async (payment: AdminPremiumPayment) => {
    try {
      const blob = await apiBlob(payment.proofUrl);
      setProof({ id: payment.id, url: URL.createObjectURL(blob) });
      setMessage('');
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Bukti pembayaran gagal dimuat.');
    }
  };
  return <section className="workspace-panel table-panel">
    <div className="panel-title-row"><div><span className="eyebrow">TINJAUAN PAKET</span><h2>Pembayaran <em>premium.</em></h2></div><span className="catalog-count">{payments.length} pembayaran</span></div>
    {message && <div className="workspace-error">{message}</div>}
    {proof && <div className="premium-proof-preview"><div><b>Bukti pembayaran #{proof.id}</b><button className="mini-action" onClick={() => setProof(null)}>Tutup</button></div><img src={proof.url} alt={`Bukti pembayaran ${proof.id}`} /></div>}
    <div className="table-scroll"><table className="data-table premium-admin-table"><thead><tr><th>Usaha / pemilik</th><th>Paket</th><th>Status & tanggal</th><th>Bukti bayar</th><th>Catatan admin</th><th>Aksi</th></tr></thead><tbody>
      {payments.length ? payments.map((payment) => <tr key={payment.id}>
        <td><b>{payment.businessName}</b><small>{payment.ownerName}</small></td>
        <td><b>{payment.planCode === '1_month' ? 'Epic · 1 bulan' : 'Mythic · 3 bulan'}</b><small>{money(payment.amount)}</small></td>
        <td><StatusBadge value={payment.entitlementStatus} /><small>Diajukan {dateText(payment.createdAt)}</small>{payment.expiresAt && <small>Aktif s.d. {dateText(payment.expiresAt)}</small>}</td>
        <td><button className="mini-action" disabled={!payment.proofAvailable} onClick={() => void showProof(payment)}>Lihat bukti</button></td>
        <td>{payment.adminNote || '—'}</td>
        <td>{payment.status === 'pending' ? <div className="table-actions"><button className="mini-action action-green" onClick={() => review(payment.id, 'approved')}>Setujui</button><button className="mini-action action-red" onClick={() => review(payment.id, 'rejected')}>Tolak</button></div> : payment.reviewedAt ? <small>{dateText(payment.reviewedAt)}</small> : '—'}</td>
      </tr>) : <TableEmpty text="Belum ada pembayaran paket premium." colSpan={6} />}
    </tbody></table></div>
  </section>;
}

function CustomersPanel({ customers }: { customers: Customer[] }) {
  return <section className="workspace-panel table-panel"><div className="panel-title-row"><div><span className="eyebrow">HUBUNGAN PELANGGAN</span><h2>Kenali <em>komunitasmu.</em></h2></div><span className="catalog-count">{customers.length} pelanggan</span></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Pelanggan</th><th>Kontak</th><th>Pesanan</th><th>Total belanja</th></tr></thead><tbody>{customers.length ? customers.map((customer) => <tr key={customer.id}><td><div className="user-table-name"><span>{customer.name.slice(0, 1)}</span><b>{customer.name}</b></div></td><td>{customer.phone || customer.email}</td><td>{customer.orderCount} transaksi</td><td><b>{money(customer.spend)}</b></td></tr>) : <TableEmpty text="Data pelanggan akan tampil setelah ada transaksi." />}</tbody></table></div></section>;
}

function AdminBusinesses({ rows, search, setSearch, review, setVisibility }: {
  rows: Array<Record<string, unknown>>; search: string; setSearch: (value: string) => void;
  review: (id: number, status: 'verified' | 'rejected') => void; setVisibility: (id: number, hidden: boolean) => void;
}) {
  return <section className="workspace-panel table-panel"><div className="panel-title-row"><div><span className="eyebrow">MODERASI DIREKTORI</span><h2>Semua <em>usaha.</em></h2></div><label className="workspace-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari usaha..." /></label></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Usaha</th><th>Pemilik</th><th>Kategori</th><th>Status</th><th>Ulasan</th><th>Aksi</th></tr></thead><tbody>{rows.length ? rows.map((row) => <tr key={String(row.id)}><td><b>{String(row.name)}</b><small>{String(row.address)}</small></td><td>{String(row.ownerName)}</td><td>{String(row.category)}</td><td><StatusBadge value={String(row.verificationStatus)} />{Boolean(row.isHidden) && <small>Disembunyikan</small>}</td><td>{String(row.reviewCount)}</td><td><div className="table-actions">{row.verificationStatus !== 'verified' && <button className="mini-action action-green" onClick={() => review(Number(row.id), 'verified')}>Setujui</button>}{row.verificationStatus !== 'rejected' && <button className="mini-action action-red" onClick={() => review(Number(row.id), 'rejected')}>Tolak</button>}<button className="mini-action" onClick={() => setVisibility(Number(row.id), !Boolean(row.isHidden))}>{Boolean(row.isHidden) ? 'Tampilkan' : 'Sembunyikan'}</button></div></td></tr>) : <TableEmpty text="Tidak ada data usaha." />}</tbody></table></div></section>;
}

function UsersPanel({ users, search, setSearch }: { users: Array<Record<string, unknown>>; search: string; setSearch: (value: string) => void }) {
  const filtered = users.filter((row) => `${row.name} ${row.email} ${row.role}`.toLowerCase().includes(search.toLowerCase()));
  return <section className="workspace-panel table-panel"><div className="panel-title-row"><div><span className="eyebrow">KOMUNITAS FINDLOC</span><h2>Pengguna <em>terdaftar.</em></h2></div><label className="workspace-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari pengguna..." /></label></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Nama pengguna</th><th>Email</th><th>Telepon</th><th>Peran</th><th>Bergabung</th></tr></thead><tbody>{filtered.length ? filtered.map((row) => <tr key={String(row.id)}><td><div className="user-table-name"><span>{String(row.name).slice(0, 1)}</span><b>{String(row.name)}</b></div></td><td>{String(row.email)}</td><td>{String(row.phone || '—')}</td><td><StatusBadge value={String(row.role)} /></td><td>{dateText(String(row.createdAt))}</td></tr>) : <TableEmpty text="Pengguna tidak ditemukan." />}</tbody></table></div></section>;
}

function AdminSales({ sales }: { sales: Sale[] }) {
  return <OrdersPanel sales={sales} isOwner={false} onStatus={() => undefined} onPayment={() => undefined} />;
}

function AdminCatalog({ items, promotions, busyPromotionId, onPromotionHomepageVisibility }: {
  items: Array<Record<string, unknown>>;
  promotions: Array<Record<string, unknown>>;
  busyPromotionId: number | null;
  onPromotionHomepageVisibility: (id: number, showOnHomepage: boolean) => void;
}) {
  const enabledPromotions = promotions.filter((item) => Boolean(item.showOnHomepage)).length;
  return <div className="admin-catalog-grid">
    <section className="workspace-panel table-panel">
      <div className="panel-title-row"><div><span className="eyebrow">PRODUK USAHA</span><h2>Semua <em>katalog.</em></h2></div><span className="catalog-count">{items.length} produk</span></div>
      <div className="table-scroll"><table className="data-table">
        <thead><tr><th>Produk</th><th>Usaha</th><th>Harga</th></tr></thead>
        <tbody>{items.length ? items.map((item) => <tr key={String(item.id)}><td><b>{String(item.name)}</b></td><td>{String(item.businessName)}</td><td>{money(item.price)}</td></tr>) : <TableEmpty text="Belum ada katalog." />}</tbody>
      </table></div>
    </section>
    <section className="workspace-panel table-panel">
      <div className="panel-title-row"><div><span className="eyebrow">KAMPANYE MITRA</span><h2>Semua <em>promosi.</em></h2></div><span className="catalog-count">{enabledPromotions} diizinkan</span></div>
      <p className="muted-copy admin-promo-hint">Aktifkan promosi yang boleh masuk pilihan halaman utama. Dari promosi aktif yang diizinkan, maksimal tiga teratas berdasarkan prioritas partner dan tanggal akhir akan ditampilkan.</p>
      <div className="table-scroll"><table className="data-table">
        <thead><tr><th>Nama promosi</th><th>Usaha</th><th>Status beranda</th><th>Aksi</th></tr></thead>
        <tbody>{promotions.length ? promotions.map((item) => {
          const id = Number(item.id);
          const showOnHomepage = Boolean(item.showOnHomepage);
          return <tr key={String(item.id)}>
            <td><b>{String(item.title)}</b><small>{dateText(String(item.startDate))}–{dateText(String(item.endDate))}</small></td>
            <td>{String(item.businessName)}</td>
            <td><span className={`homepage-promo-status${showOnHomepage ? ' is-visible' : ''}`}>{showOnHomepage ? 'Diizinkan tampil' : 'Tidak ditampilkan'}</span></td>
            <td><button
              className={`mini-action ${showOnHomepage ? 'action-red' : 'action-green'}`}
              disabled={busyPromotionId === id}
              onClick={() => onPromotionHomepageVisibility(id, !showOnHomepage)}
            >{busyPromotionId === id ? 'Menyimpan...' : showOnHomepage ? 'Sembunyikan' : 'Izinkan tampil'}</button></td>
          </tr>;
        }) : <TableEmpty text="Belum ada promosi." colSpan={4} />}</tbody>
      </table></div>
    </section>
  </div>;
}
