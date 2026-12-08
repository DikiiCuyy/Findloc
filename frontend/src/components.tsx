import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  ArrowUpRight, Heart, Instagram, MapPin, Menu, Moon, Search, ShoppingBag, Sparkles, Sun, X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useCart } from './cart';
import type { Business } from './types';
import { formatRupiah, getSessionUser, mediaUrl } from './api';

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className={`brand-lockup ${light ? 'text-white' : ''}`}>
      <span className="brand-mark"><img src="/findloc-logo.png" alt="" /></span>
      <span>findloc<span className="brand-dot">.</span></span>
    </Link>
  );
}

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('findloc-theme') === 'dark');
  const { count } = useCart();
  const [user, setUser] = useState(getSessionUser);
  const location = useLocation();
  useEffect(() => {
    const theme = darkMode ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('findloc-theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', darkMode ? '#171d1a' : '#edf2eb');
  }, [darkMode]);
  useEffect(() => {
    const sync = () => setUser(getSessionUser());
    window.addEventListener('findloc-session-change', sync);
    return () => window.removeEventListener('findloc-session-change', sync);
  }, []);
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Brand />
        {user && <nav className={`main-nav ${menuOpen ? 'main-nav-open' : ''}`}>
          <NavLink to="/" onClick={() => setMenuOpen(false)}>Jelajahi</NavLink>
          <a href="/#promo" onClick={() => setMenuOpen(false)}>Promo</a>
          <a href="/#tentang" onClick={() => setMenuOpen(false)}>Tentang</a>
          <Link to="/workspace" onClick={() => setMenuOpen(false)}>Ruang kerja</Link>
        </nav>}
        <div className="header-actions">
          <button
            className="theme-toggle"
            type="button"
            onClick={() => setDarkMode((enabled) => !enabled)}
            aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            aria-pressed={darkMode}
            title={darkMode ? 'Mode gelap aktif' : 'Mode terang aktif'}
          >
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {user && <Link to="/cart" className="cart-button" aria-label="Buka keranjang">
            <ShoppingBag size={18} />
            <span>Keranjang</span>
            {count > 0 && <b>{count}</b>}
          </Link>}
          {user
            ? <Link to="/workspace" className="avatar-link" title={user.name}>{user.name.slice(0, 1).toUpperCase()}</Link>
            : location.pathname !== '/auth' && <Link to="/auth" className="button button-dark button-small">Masuk <ArrowUpRight size={15} /></Link>}
          {user && <button className="mobile-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label="Buka menu">
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer" id="tentang">
      <div className="footer-inner">
        <div><Brand light /><p>Temukan yang dekat.<br />Dukung yang lokal.</p></div>
        <div className="footer-note"><span>SEKITAR KAMPUS, LEBIH HIDUP.</span><p>Setiap pilihan lokal punya cerita.<br />Yuk, jadi bagian dari cerita mereka.</p></div>
        <div className="footer-social"><a href="https://instagram.com" aria-label="Instagram"><Instagram size={19} /></a><span>© 2026 Findloc</span></div>
      </div>
    </footer>
  );
}

export function PageShell({ children }: { children: React.ReactNode }) {
  return <><SiteHeader />{children}<SiteFooter /></>;
}

export function BusinessCard({ business, index = 0 }: { business: Business; index?: number }) {
  return (
    <Link to={`/umkm/${business.id}`} className="business-card" style={{ animationDelay: `${index * 45}ms` }}>
      <div className="business-card-art" style={{ background: `linear-gradient(145deg, ${business.categoryColor}25, #edf2e8)` }}>
        {business.photo
          ? <img className="business-card-photo" src={mediaUrl(business.photo)} alt={`Foto ${business.name}`} loading="lazy" />
          : <span className="business-art-emoji">{business.categoryIcon || '🏪'}</span>}
        <span className="business-category">{business.category}</span>
        {business.hasPromotion && <span className="promo-pill"><Sparkles size={12} /> Ada promo</span>}
        <button className="save-button" aria-label="Simpan usaha" onClick={(event) => event.preventDefault()}><Heart size={16} /></button>
      </div>
      <div className="business-card-body">
        <div className="business-title-row">
          <h3>{business.name}</h3>
          <span className="rating"><span>★</span> {Number(business.rating || 0).toFixed(1)}</span>
        </div>
        <p className="business-address"><MapPin size={14} />{business.address}</p>
        <div className="business-card-bottom">
          <span>{formatRupiah(business.priceMin || 0)}<i> mulai</i></span>
          <span className="card-distance">{business.distanceKm == null ? 'Lihat detail' : `${Number(business.distanceKm).toFixed(1)} km`} <ArrowUpRight size={14} /></span>
        </div>
      </div>
    </Link>
  );
}

export function SearchIcon() {
  return <Search size={19} />;
}
