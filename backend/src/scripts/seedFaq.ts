/**
 * Seed loader: reads SEED_DATA/epic_vendor_faq.json and inserts each entry
 * into the FaqEntry table, then asks the AI service to compute and write
 * embeddings for any rows whose embedding column is still NULL.
 *
 * Run after `prisma migrate deploy`. Idempotent: existing rows are upserted.
 */

import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import url from 'url';
import axios from 'axios';

const __filename = url.fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SEED_PATH = path.resolve(
  __dirname,
  '../../../SEED_DATA/epic_vendor_faq.json'
);
const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8084';

interface SeedEntry {
  id: string;
  section: string;
  title: string;
  url: string;
  question: string;
  answer: string;
}

async function main() {
  if (!fs.existsSync(SEED_PATH)) {
    throw new Error(`Seed file not found at ${SEED_PATH}`);
  }
  const raw = JSON.parse(fs.readFileSync(SEED_PATH, 'utf-8'));
  const entries: SeedEntry[] = raw.entries ?? [];
  if (!entries.length) {
    throw new Error('Seed file contains no entries');
  }

  const prisma = new PrismaClient();

  console.log(`Loading ${entries.length} FAQ entries from ${SEED_PATH}`);

  // Upsert text rows first. Embeddings are written separately because
  // Prisma cannot type pgvector columns.
  for (const e of entries) {
    await prisma.faqEntry.upsert({
      where: { id: e.id },
      update: {
        section: e.section,
        title: e.title,
        url: e.url,
        question: e.question,
        answer: e.answer,
      },
      create: {
        id: e.id,
        section: e.section,
        title: e.title,
        url: e.url,
        question: e.question,
        answer: e.answer,
      },
    });
  }
  console.log(`Upserted ${entries.length} FAQ rows`);

  // Ask the AI service to (re)embed every row. The /ai/reindex endpoint
  // pulls the rows itself and writes the vectors back via pgvector — that
  // keeps embedding model knowledge inside the Python service so we never
  // hardcode model names or dimensions in TypeScript.
  console.log(`Triggering reindex at ${AI_SERVICE_URL}/ai/reindex`);
  try {
    const { data } = await axios.post(
      `${AI_SERVICE_URL}/ai/reindex`,
      {},
      { timeout: 120000 }
    );
    console.log('Reindex result:', data);
  } catch (err: any) {
    console.error(
      'Reindex failed — start the AI service then run `npm run seed` again.',
      err.message
    );
    process.exitCode = 1;
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
