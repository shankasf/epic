/**
 * Backend integration tests for the sessions and faq routes.
 *
 * These tests boot a real Express app against the configured DATABASE_URL,
 * so make sure `npm run prisma:migrate` has been run and the FAQ seed has
 * been loaded before running them. They use supertest to drive HTTP and
 * clean up after themselves.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import sessionsRouter from '../../backend/src/routes/sessions';
import faqRouter from '../../backend/src/routes/faq';

const prisma = new PrismaClient();
const app = express();
app.use(express.json());
app.locals.prisma = prisma;
app.use('/api/sessions', sessionsRouter);
app.use('/api/faq', faqRouter);

const createdSessionIds: string[] = [];

beforeAll(async () => {
  await prisma.$connect();
});

afterAll(async () => {
  // Clean up only the sessions this test created — never touch other rows.
  for (const id of createdSessionIds) {
    await prisma.session.delete({ where: { id } }).catch(() => undefined);
  }
  await prisma.$disconnect();
});

describe('POST /api/sessions', () => {
  it('creates a new session with default name', async () => {
    const res = await request(app).post('/api/sessions').send({});
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('id');
    expect(res.body.name).toBe('New Chat');
    createdSessionIds.push(res.body.id);
  });

  it('creates a session with a custom name', async () => {
    const res = await request(app)
      .post('/api/sessions')
      .send({ name: 'Test session' });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Test session');
    createdSessionIds.push(res.body.id);
  });
});

describe('GET /api/sessions', () => {
  it('returns a list of sessions including the ones we just created', async () => {
    const res = await request(app).get('/api/sessions');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.sessions)).toBe(true);
    const ids = res.body.sessions.map((s: { id: string }) => s.id);
    for (const created of createdSessionIds) {
      expect(ids).toContain(created);
    }
  });
});

describe('GET /api/sessions/:id', () => {
  it('returns 404 for an unknown session id', async () => {
    const res = await request(app).get('/api/sessions/does-not-exist');
    expect(res.status).toBe(404);
  });

  it('returns the session with empty messages array for a fresh session', async () => {
    const id = createdSessionIds[0];
    const res = await request(app).get(`/api/sessions/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(id);
    expect(res.body.messages).toEqual([]);
  });
});

describe('GET /api/faq', () => {
  it('returns the seeded FAQ entries', async () => {
    const res = await request(app).get('/api/faq');
    expect(res.status).toBe(200);
    expect(res.body.count).toBeGreaterThanOrEqual(12);
    expect(Array.isArray(res.body.entries)).toBe(true);
    // Spot-check the schema of one entry.
    const sample = res.body.entries[0];
    expect(sample).toHaveProperty('id');
    expect(sample).toHaveProperty('section');
    expect(sample).toHaveProperty('title');
    expect(sample).toHaveProperty('url');
    expect(sample).toHaveProperty('question');
    expect(sample).toHaveProperty('answer');
  });

  it('returns 404 for an unknown FAQ entry id', async () => {
    const res = await request(app).get('/api/faq/does-not-exist');
    expect(res.status).toBe(404);
  });
});
