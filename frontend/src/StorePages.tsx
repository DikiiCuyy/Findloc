import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { gsap } from 'gsap';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Check, Clock3, MapPin, MessageCircle, Minus, Plus, ShoppingBag, Star, Store, Truck, UserRound,
} from 'lucide-react';
import { api, formatRupiah, getSessionUser, mediaUrl, saveSession } from './api';
import { useCart } from './cart';
import { PageShell } from './components';
import { promotionTypeLabel } from './promotion-utils';
import type { Business, CatalogItem } from './types';

interface BusinessDetail extends Business {
  items: CatalogItem[];
  reviews: Array<{ id: number; rating: number; comment: string | null; createdAt: string; customerName: string }>;
  promotions: Array<{ id: number; title: string; description: string; promotionType: string; image: string | null; endDate: string }>;
}

export function BusinessPage() {
  const { id } = useParams();
  const [business, setBusiness] = useState<BusinessDetail | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewMessage, setReviewMessage] = useState('');
  const { add } = useCart();
  const navigate = useNavigate();
  const sessionUser = getSessionUser();

  useEffect(() => {
    api<BusinessDetail>(`/umkm/${id}`).then(setBusiness).catch((cause: Error) => setError(cause.message));
  }, [id]);

  const addItem = (item: CatalogItem) => {
    if (!business) return;
    if (!add(item, business.id, business.name)) {
      setToast('Keranjang hanya bisa berisi produk dari satu usaha. Selesaikan atau kosongkan keranjangmu dulu.');
      return;
    }
    setToast(`${item.name} ditambahkan ke keranjang.`);
    window.setTimeout(() => setToast(''), 2600);
  };

  const submitReview = async () => {
    if (!getSessionUser()) {
      setReviewMessage('Masuk sebagai pelanggan untuk menulis ulasan.');
      return;
    }
    try {
      await api(`/umkm/${id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating, comment }),
      });
      setReviewMessage('Terima kasih, ulasanmu sudah dikirim.');
      setComment('');
    } catch (cause) {
      setReviewMessage(cause instanceof Error ? cause.message : 'Ulasan gagal dikirim.');
    }
  };

  if (error) return <PageShell><main className="page-wrap"><Link to="/" className="back-link"><ArrowLeft size={16} /> Kembali ke jelajahi</Link><div className="error-panel"><b>Usaha tidak dapat dimuat</b><span>{error}</span></div></main></PageShell>;
  if (!business) return <PageShell><main className="page-wrap"><div className="loading-panel"><span className="spinner" />Memuat detail usaha...</div></main></PageShell>;

  return (
    <PageShell>
      <main className="page-wrap detail-page">
        <Link to="/" className="back-link"><ArrowLeft size={16} /> Jelajahi usaha lain</Link>
        <section className="detail-hero">
          <div className={`detail-art ${business.photo ? 'has-photo' : ''}`} style={{ background: `linear-gradient(145deg, ${business.categoryColor}3d, #f3f5e8)` }}>
            {business.photo
              ? <img className="detail-profile-photo" src={mediaUrl(business.photo)} alt={`Foto profil ${business.name}`} />
              : <span>{business.categoryIcon || '🏪'}</span>}
            <small>{business.category}</small>
            <div className="detail-art-label">CERITA LOKAL<br /><b>DIMULAI DI SINI</b></div>
          </div>
          <div className="detail-intro">
            <div className="eyebrow"><span className="eyebrow-dot" /> USAHA LOKAL PILIHAN</div>
            <h1>{business.name}</h1>
            <p className="detail-description">{business.description || 'Temukan produk dan layanan lokal untuk kebutuhanmu di sekitar kampus.'}</p>
            <div className="detail-meta"><span><Star size={15} fill="currentColor" /> {Number(business.rating).toFixed(1)} ({business.reviewCount} ulasan)</span><span><Clock3 size={15} /> {business.openingHours || 'Jam operasional belum tersedia'}</span></div>
            <p className="business-address detail-address"><MapPin size={16} />{business.address}</p>
            <div className="detail-actions">
              <Link className="button button-dark" to={`/directions/${business.id}`}>Lihat arah <ArrowUpRight size={16} /></Link>
              {sessionUser?.role === 'user' && <button className="button button-outline" type="button" onClick={() => navigate(`/messages?businessId=${business.id}`)}><MessageCircle size={16} /> Hubungi usaha</button>}
              {sessionUser?.role === 'owner' && <button className="button button-outline" type="button" onClick={() => navigate('/messages')}><MessageCircle size={16} /> Buka inbox</button>}
            </div>
          </div>
        </section>

        {business.promotions.length > 0 && <div className="detail-promo">
          {business.promotions[0]?.image && <img className="detail-promo-image" src={mediaUrl(`/uploads/promotions/${business.promotions[0].image}`)} alt="" />}
          <span>✦ PROMO AKTIF</span><div><b>{business.promotions[0]?.title}</b><p>{business.promotions[0]?.description}</p><small>{promotionTypeLabel(business.promotions[0]?.promotionType ?? '')}</small></div>
          <span className="promo-until">s.d. {new Date(business.promotions[0]?.endDate ?? '').toLocaleDateString('id-ID')}</span>
        </div>}

        <section className="detail-content-grid">
          <div className="detail-catalog">
            <div className="section-heading detail-section-heading"><div><span className="eyebrow">DARI DAPUR & TOKO MEREKA</span><h2>Menu & <em>produk.</em></h2></div><span className="catalog-count">{business.items.length} pilihan</span></div>
            {business.items.length === 0
              ? <div className="empty-panel"><span>🛍️</span><b>Katalog sedang disiapkan.</b><p>Hubungi mitra untuk info produk dan harga terbaru.</p></div>
              : <div className="catalog-list">{business.items.map((item, index) => (
                <article className="catalog-item" key={item.id}>
                  {item.photo
                    ? <img className="catalog-item-photo" src={mediaUrl(item.photo)} alt={`Foto ${item.name}`} loading="lazy" />
                    : <div className={`catalog-emoji catalog-emoji-${index % 4}`}>{business.categoryIcon || '✦'}</div>}
                  <div className="catalog-item-info"><h3>{item.name}</h3><p>{item.description || 'Pilihan lokal favorit pelanggan.'}</p><b>{formatRupiah(item.price)}</b></div>
                  <button className="add-item-button" onClick={() => addItem(item)} aria-label={`Tambah ${item.name}`}><Plus size={18} /></button>
                </article>
              ))}</div>}
          </div>
          <aside className="detail-aside">
            <div className="aside-card"><div className="aside-card-icon"><Truck size={20} /></div><h3>Belanja lokal itu mudah.</h3><p>Pilih produk, masukkan ke keranjang, lalu konfirmasi pesanan langsung di Findloc.</p><Link to="/cart" className="text-link">Lihat keranjang <ArrowRight size={15} /></Link></div>
            <div className="aside-card aside-map-card"><span>LOKASI MITRA</span><div><MapPin size={20} /><b>{business.address}</b></div><Link to={`/directions/${business.id}`}>Buka peta <ArrowUpRight size={14} /></Link></div>
          </aside>
        </section>

        <section className="reviews-section">
          <div className="section-heading"><div><span className="eyebrow">CERITA DARI PELANGGAN</span><h2>Katanya <em>mereka.</em></h2></div></div>
          <div className="review-layout">
            <div className="review-list">
              {business.reviews.length === 0 ? <p className="muted-copy">Belum ada ulasan. Jadilah yang pertama berbagi cerita!</p> : business.reviews.map((review) => (
                <article className="review-card" key={review.id}><div className="review-avatar">{review.customerName.slice(0, 1)}</div><div><div className="review-top"><b>{review.customerName}</b><span>{'★'.repeat(review.rating)}<i>{'★'.repeat(5 - review.rating)}</i></span></div><p>{review.comment || 'Pelanggan memberi rating untuk usaha ini.'}</p><small>{new Date(review.createdAt).toLocaleDateString('id-ID')}</small></div></article>
              ))}
            </div>
            <div className="review-form"><h3>Pernah berkunjung?</h3><p>Ceritakan pengalamanmu untuk bantu teman lain.</p><div className="rating-picker">{[1, 2, 3, 4, 5].map((value) => <button key={value} onClick={() => setRating(value)} aria-label={`${value} bintang`}><Star size={21} fill={value <= rating ? 'currentColor' : 'none'} /></button>)}</div><textarea value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Bagikan cerita singkatmu..." rows={3} /><button className="button button-dark button-full" onClick={submitReview}>Kirim ulasan <ArrowRight size={15} /></button>{reviewMessage && <small className="form-message">{reviewMessage}</small>}</div>
          </div>
        </section>
      </main>
      {toast && <div className="toast"><Check size={17} />{toast}</div>}
    </PageShell>
  );
}

export function CartPage() {
  const { lines, total, change, clear } = useCart();
  const navigate = useNavigate();
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'qris'>('cash');
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const [saleCode, setSaleCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submitOrder = async () => {
    if (!getSessionUser()) {
      navigate('/auth', { state: { next: '/cart' } });
      return;
    }
    const user = getSessionUser();
    if (user?.role !== 'user') {
      setMessage('Checkout pelanggan hanya tersedia untuk akun pelanggan.');
      return;
    }
    if (!lines.length || !lines[0]) return;
    setSubmitting(true);
    setMessage('');
    try {
      const result = await api<{ saleCode: string }>('/sales', {
        method: 'POST',
        body: JSON.stringify({
          umkmId: lines[0].umkmId,
          channel: 'online',
          paymentMethod,
          notes,
          items: lines.map((line) => ({ itemId: line.id, quantity: line.quantity })),
        }),
      });
      setSaleCode(result.saleCode);
      clear();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Pesanan gagal dibuat.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageShell>
      <main className="page-wrap cart-page">
        <Link to="/" className="back-link"><ArrowLeft size={16} /> Kembali menjelajah</Link>
        <div className="section-heading"><div><span className="eyebrow">PESANAN LOKALMU</span><h1>Keranjang <em>belanja.</em></h1></div><span className="catalog-count">{lines.reduce((count, line) => count + line.quantity, 0)} produk</span></div>
        {saleCode ? (
          <section className="order-success"><div className="success-check"><Check size={28} /></div><span>PESANAN BERHASIL DIBUAT</span><h2>Siap, pesananmu <em>sudah masuk.</em></h2><p>Kode pesanan <b>{saleCode}</b>. Mitra akan menyiapkannya. Kamu bisa cek pembaruan status di ruang kerjamu.</p><div><Link to="/workspace" className="button button-dark">Lihat pesanan <ArrowRight size={15} /></Link><Link to="/" className="button button-outline">Lanjut jelajah</Link></div></section>
        ) : !lines.length ? (
          <div className="empty-cart"><div><ShoppingBag size={27} /></div><h2>Keranjangmu masih kosong.</h2><p>Yuk cari sesuatu yang enak dan dukung usaha lokal.</p><Link to="/" className="button button-dark">Jelajahi UMKM <ArrowRight size={15} /></Link></div>
        ) : (
          <div className="checkout-layout">
            <section className="checkout-lines">
              <div className="checkout-merchant"><span className="merchant-avatar">{lines[0]?.businessName.slice(0, 1)}</span><div><small>PESAN DARI</small><b>{lines[0]?.businessName}</b></div><span className="pickup-label"><MapPin size={13} /> Ambil di tempat</span></div>
              {lines.map((line) => <article className="checkout-line" key={line.id}>{line.photo ? <img className="checkout-product-photo" src={mediaUrl(line.photo)} alt={`Foto ${line.name}`} loading="lazy" /> : <span className="catalog-emoji">{'🛍️'}</span>}<div className="checkout-line-info"><b>{line.name}</b><span>{formatRupiah(line.price)} / item</span><strong>{formatRupiah(line.price * line.quantity)}</strong></div><div className="quantity-control"><button onClick={() => change(line.id, -1)} aria-label="Kurangi"><Minus size={14} /></button><b>{line.quantity}</b><button onClick={() => change(line.id, 1)} aria-label="Tambah"><Plus size={14} /></button></div></article>)}
              <label className="notes-field">Catatan untuk mitra<textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Contoh: sambal dipisah ya..." rows={3} /></label>
            </section>
            <aside className="checkout-summary"><h3>Ringkasan pesanan</h3><div className="summary-row"><span>Subtotal</span><b>{formatRupiah(total)}</b></div><div className="summary-row"><span>Biaya layanan</span><b>Gratis</b></div><hr /><div className="summary-row summary-total"><span>Total</span><b>{formatRupiah(total)}</b></div><fieldset className="payment-options"><legend>Metode pembayaran</legend><label className={paymentMethod === 'cash' ? 'selected' : ''}><input type="radio" value="cash" checked={paymentMethod === 'cash'} onChange={() => setPaymentMethod('cash')} /><span>💵</span><div><b>Tunai</b><small>Bayar langsung ke mitra</small></div></label><label className={paymentMethod === 'qris' ? 'selected' : ''}><input type="radio" value="qris" checked={paymentMethod === 'qris'} onChange={() => setPaymentMethod('qris')} /><span>📱</span><div><b>QRIS</b><small>Konfirmasi manual dengan mitra</small></div></label></fieldset>{message && <div className="form-error">{message}</div>}<button className="button button-dark button-full" onClick={submitOrder} disabled={submitting}>{submitting ? 'Memproses...' : 'Buat pesanan'} <ArrowRight size={16} /></button><small className="safe-note">Pesanan diproses langsung oleh UMKM. Pembayaran dicatat saat transaksi.</small></aside>
          </div>
        )}
      </main>
    </PageShell>
  );
}

export function AuthPage() {
  const navigate = useNavigate();
  const authRoot = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [accountRole, setAccountRole] = useState<'user' | 'owner'>('user');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useLayoutEffect(() => {
    const root = authRoot.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const context = gsap.context(() => {
      gsap.fromTo(
        '.auth-visual, .auth-form-wrap',
        { autoAlpha: 0, y: 18 },
        { autoAlpha: 1, y: 0, duration: 0.65, stagger: 0.12, ease: 'power3.out', clearProps: 'all' },
      );
    }, root);
    return () => context.revert();
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage('');
    try {
      const result = await api<{ token: string; user: import('./types').User }>(`/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify(mode === 'register'
          ? { name, phone, email, password, role: accountRole }
          : { email, password }),
      });
      saveSession(result.token, result.user);
      navigate('/', { replace: true });
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Tidak bisa masuk saat ini.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageShell>
      <main ref={authRoot} className="auth-page page-wrap">
        <div className="auth-visual"><span className="eyebrow"><span className="eyebrow-dot" /> SATU AKUN, BANYAK CERITA</span><h1>Jadi bagian dari<br /><em>yang lokal.</em></h1><p>Temukan tempat favorit, pesan langsung, dan tumbuhkan usaha di sekitar kampus.</p><div className="auth-visual-figure"><span>☕</span><i>✦</i><b>Tempatmu<br />ada di sini.</b></div><div className="auth-quote">“Dari kampus, untuk sekitar.” <span>— komunitas Findloc</span></div></div>
        <div className="auth-form-wrap">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={mode}
              initial={{ opacity: 0, y: 9 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -7 }}
              transition={{ duration: reduceMotion ? 0 : 0.2, ease: 'easeOut' }}
            >
              <div className="auth-form-head"><span className="eyebrow">{mode === 'login' ? 'AKSES ANGGOTA FINDLOC' : 'MULAI CERITA BARUMU'}</span><h2>{mode === 'login' ? 'Masuk ke Findloc.' : 'Buat akun Findloc.'}</h2><p>{mode === 'login' ? 'Masuk untuk mulai menjelajah dan mendukung usaha lokal.' : 'Pilih peranmu untuk memulai di Findloc.'}</p></div>
              <form onSubmit={submit} className="auth-form">
            {mode === 'register' && <fieldset className="account-role-select"><legend>Daftar sebagai</legend><div className="account-role-options">
              <label className={`account-role-option ${accountRole === 'user' ? 'selected' : ''}`}>
                <span className="account-role-icon"><UserRound size={18} /></span>
                <span className="account-role-copy"><b>Pelanggan</b><small>Jelajahi dan pesan dari usaha lokal.</small></span>
                <input type="radio" name="accountRole" value="user" checked={accountRole === 'user'} onChange={() => setAccountRole('user')} />
              </label>
              <label className={`account-role-option ${accountRole === 'owner' ? 'selected' : ''}`}>
                <span className="account-role-icon"><Store size={18} /></span>
                <span className="account-role-copy"><b>Pemilik UMKM</b><small>Daftarkan usaha dan kelola pesanan.</small></span>
                <input type="radio" name="accountRole" value="owner" checked={accountRole === 'owner'} onChange={() => setAccountRole('owner')} />
              </label>
            </div><small className="account-role-hint">{accountRole === 'owner' ? 'Profil usaha akan ditinjau admin sebelum tampil di direktori.' : 'Kamu bisa langsung menjelajah, memesan, dan memberi ulasan.'}</small></fieldset>}
            {mode === 'register' && <><label>Nama lengkap<input required minLength={2} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="Nama kamu" /></label><label>Nomor telepon <small>(opsional)</small><input maxLength={20} value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="08xx xxxx xxxx" /></label></>}
            <label>Email<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nama@email.com" /></label>
            <label>Kata sandi<input required type="password" minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Minimal 8 karakter" /></label>
            {message && <div className="form-error">{message}</div>}
            <button type="submit" className="button button-dark button-full" disabled={submitting}>{submitting ? 'Sebentar...' : mode === 'login' ? 'Masuk' : 'Buat akun'} <ArrowRight size={16} /></button>
              </form>
              <p className="auth-switch">{mode === 'login' ? 'Belum punya akun?' : 'Sudah punya akun?'} <button onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setMessage(''); }}>{mode === 'login' ? 'Daftar gratis' : 'Masuk'}</button></p>
              <div className="auth-perks"><span><Check size={14} /> Wajib masuk untuk menjelajah Findloc</span><span><Check size={14} /> Pemilik UMKM dapat mendaftarkan usaha; akun admin dikelola terpisah</span></div>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </PageShell>
  );
}
