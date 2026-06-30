import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import pinoHttp from 'pino-http';
import rateLimit from 'express-rate-limit';

import { authRouter } from './routes/auth';
import { verifyRouter } from './routes/verify';
import { soilRouter } from './routes/soil';
import { lotsRouter } from './routes/lots';
import { animalsRouter } from './routes/animals';
import { checkinsRouter } from './routes/checkins';
import { adminImportRouter } from './routes/admin/import';
import { adminRanchesRouter } from './routes/admin/ranches';
import { adminCheckinsRouter } from './routes/admin/checkins';
import { exportRouter } from './routes/export';
import { errorHandler } from './middleware/errorHandler';
import { config } from './config';

const app = express();

app.set('trust proxy', 1);

app.use(helmet());
app.use(cors({ origin: config.CORS_ORIGIN, credentials: true }));
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(pinoHttp({ level: config.LOG_LEVEL }));

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 200, standardHeaders: true, legacyHeaders: false });
const strictLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false });

app.use('/api', limiter);
app.use('/api/auth', strictLimiter);

app.get('/health', (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

app.use('/api/auth', authRouter);
app.use('/api/verify', verifyRouter);
app.use('/api/soil', soilRouter);
app.use('/api/lots', lotsRouter);
app.use('/api/animals', animalsRouter);
app.use('/api/checkins', checkinsRouter);
app.use('/api/export', exportRouter);
app.use('/api/admin/import', adminImportRouter);
app.use('/api/admin/ranches', adminRanchesRouter);
app.use('/api/admin/checkins', adminCheckinsRouter);

app.use(errorHandler);

app.listen(config.PORT, () => {
  console.log(`EverSoil API running on :${config.PORT} [${config.NODE_ENV}]`);
});

export default app;
