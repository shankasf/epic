import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const router = Router();
const getPrisma = (req: Request): PrismaClient => req.app.locals.prisma;

// Create a new chat session
router.post('/', async (req: Request, res: Response) => {
  try {
    const prisma = getPrisma(req);
    const { name } = req.body ?? {};
    const session = await prisma.session.create({
      data: { name: name || 'New Chat' },
    });
    res.status(201).json(session);
  } catch (err) {
    console.error('Error creating session:', err);
    res.status(500).json({ error: 'Failed to create session' });
  }
});

// List sessions, newest first
router.get('/', async (req: Request, res: Response) => {
  try {
    const prisma = getPrisma(req);
    const limit = Math.min(parseInt((req.query.limit as string) || '50', 10), 100);
    const sessions = await prisma.session.findMany({
      take: limit,
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: { select: { messages: true } },
      },
    });
    res.json({ sessions });
  } catch (err) {
    console.error('Error listing sessions:', err);
    res.status(500).json({ error: 'Failed to list sessions' });
  }
});

// Get a single session with all messages and citations
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const prisma = getPrisma(req);
    const { id } = req.params;
    const session = await prisma.session.findUnique({
      where: { id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            citations: {
              orderBy: { rank: 'asc' },
              include: {
                faqEntry: {
                  select: { id: true, title: true, section: true, url: true },
                },
              },
            },
          },
        },
      },
    });
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }
    res.json(session);
  } catch (err) {
    console.error('Error getting session:', err);
    res.status(500).json({ error: 'Failed to get session' });
  }
});

// Rename a session
router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const prisma = getPrisma(req);
    const { id } = req.params;
    const { name } = req.body ?? {};
    if (!name || typeof name !== 'string') {
      return res.status(400).json({ error: 'name is required' });
    }
    const session = await prisma.session.update({ where: { id }, data: { name } });
    res.json(session);
  } catch (err) {
    console.error('Error updating session:', err);
    res.status(500).json({ error: 'Failed to update session' });
  }
});

// Delete a session
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const prisma = getPrisma(req);
    const { id } = req.params;
    await prisma.session.delete({ where: { id } });
    res.status(204).send();
  } catch (err) {
    console.error('Error deleting session:', err);
    res.status(500).json({ error: 'Failed to delete session' });
  }
});

export default router;
