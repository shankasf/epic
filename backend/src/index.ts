import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import sessionsRouter from './routes/sessions.js';
import chatRouter from './routes/chat.js';
import faqRouter from './routes/faq.js';

dotenv.config();

const app = express();
const prisma = new PrismaClient();
const PORT = process.env.PORT || 3001;

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || '*',
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));

app.locals.prisma = prisma;

// Request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    console.log(
      `[${req.method}] ${req.url} -> ${res.statusCode} (${Date.now() - start}ms)`
    );
  });
  next();
});

app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', db: 'reachable', timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ status: 'degraded', db: 'unreachable' });
  }
});

app.use('/api/sessions', sessionsRouter);
app.use('/api/chat', chatRouter);
app.use('/api/faq', faqRouter);

app.use(
  (err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  }
);

process.on('SIGTERM', async () => {
  console.log('SIGTERM received, shutting down...');
  await prisma.$disconnect();
  process.exit(0);
});

app.listen(PORT, () => {
  console.log(`Backend listening on port ${PORT}`);
});

export { prisma };
