import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const router = Router();
const getPrisma = (req: Request): PrismaClient => req.app.locals.prisma;

// List all FAQ entries (no embedding column — that's only for retrieval).
// Used by the frontend to render an "All topics" panel and by tests.
router.get('/', async (req: Request, res: Response) => {
  try {
    const prisma = getPrisma(req);
    const entries = await prisma.faqEntry.findMany({
      select: {
        id: true,
        section: true,
        title: true,
        url: true,
        question: true,
        answer: true,
      },
      orderBy: [{ section: 'asc' }, { id: 'asc' }],
    });
    res.json({ entries, count: entries.length });
  } catch (err) {
    console.error('Error listing FAQ entries:', err);
    res.status(500).json({ error: 'Failed to list FAQ entries' });
  }
});

// Single entry by id, used when the frontend wants to expand a citation.
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const prisma = getPrisma(req);
    const entry = await prisma.faqEntry.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        section: true,
        title: true,
        url: true,
        question: true,
        answer: true,
      },
    });
    if (!entry) {
      return res.status(404).json({ error: 'FAQ entry not found' });
    }
    res.json(entry);
  } catch (err) {
    console.error('Error getting FAQ entry:', err);
    res.status(500).json({ error: 'Failed to get FAQ entry' });
  }
});

export default router;
