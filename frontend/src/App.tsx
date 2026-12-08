import { useEffect, useState } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import Lenis from 'lenis';
import { getSessionUser } from './api';
import DashboardPage from './DashboardPage';
import DirectionsPage from './DirectionsPage';
import HomePage from './HomePage';
import MessagesPage from './MessagesPage';
import { AuthPage, BusinessPage, CartPage } from './StorePages';

function useAuthenticated() {
  const [authenticated, setAuthenticated] = useState(() =>
    Boolean(localStorage.getItem('findloc-token') && getSessionUser()),
  );

  useEffect(() => {
    const sync = () => setAuthenticated(Boolean(localStorage.getItem('findloc-token') && getSessionUser()));
    window.addEventListener('findloc-session-change', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('findloc-session-change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return authenticated;
}

function RequireAuth() {
  const authenticated = useAuthenticated();
  const location = useLocation();
  return authenticated
    ? <Outlet />
    : <Navigate to="/auth" replace state={{ from: location }} />;
}

function GuestOnly() {
  const authenticated = useAuthenticated();
  return authenticated ? <Navigate to="/" replace /> : <AuthPage />;
}

export default function App() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const lenis = new Lenis({ autoRaf: true, smoothWheel: true });
    return () => lenis.destroy();
  }, []);

  return (
    <Routes>
      <Route path="/auth" element={<GuestOnly />} />
      <Route element={<RequireAuth />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/directions/:id" element={<DirectionsPage />} />
        <Route path="/umkm/:id" element={<BusinessPage />} />
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="/workspace" element={<DashboardPage />} />
        <Route path="*" element={<HomePage />} />
      </Route>
    </Routes>
  );
}
