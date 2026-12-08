import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { businessPhotoDirectory } from './business-photo.js';
import { config } from './config.js';
import { catalogPhotoDirectory } from './catalog-photo.js';
import { imageDirectory } from './image-upload.js';
import chatRoutes from './routes/chat.js';
import adminRoutes from './routes/admin.js';
import premiumAdminRoutes from './routes/admin-premium.js';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import directoryRoutes from './routes/directory.js';
import premiumOwnerRoutes from './routes/owner-premium.js';
import ownerRoutes from './routes/owner.js';
import salesRoutes from './routes/sales.js';

const app = express();

app.use(helmet());
app.use(cors({ origin: config.FRONTEND_ORIGIN }));
app.use('/uploads/businesses', (_req, res, next) => {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}, express.static(businessPhotoDirectory, { maxAge: '1d' }));
app.use('/uploads/catalog', (_req, res, next) => {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}, express.static(catalogPhotoDirectory, { maxAge: '1d' }));
app.use('/uploads/promotions', (_req, res, next) => {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}, express.static(imageDirectory('promotions'), { maxAge: '1d' }));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => res.json({ status: 'ok', name: 'Findloc API' }));
app.use('/api/auth', authRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api', directoryRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/owner', ownerRoutes);
app.use('/api/owner', premiumOwnerRoutes);
app.use('/api/sales', salesRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin', premiumAdminRoutes);

app.use((_req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
});

export default app;
