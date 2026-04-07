import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { callAiService } from '../services/aiService.js';

const router = Router();
const getPrisma = (req: Request): PrismaClient => req.app.locals.prisma;

// Send a message into a session and get the assistant's reply.
//
// Flow:
//   1. Validate input.
//   2. Persist the user message.
//   3. Pull the prior turns of the session (chronological) so the AI service
//      can use them as short-term conversation memory.
//   4. Forward to the AI service, which performs pgvector retrieval and
//      composes the answer with grounding metadata.
//   5. Persist the assistant message + citations atomically.
//   6. Auto-name the session from the first user message.
router.post('/:sessionId/messages', async (req: Request, res: Response) => {
  const prisma = getPrisma(req);
  const { sessionId } = req.params;
  const message = (req.body?.message ?? '').toString();

  if (!message.trim()) {
    return res.status(400).json({ error: 'message is required' });
  }
  if (message.length > 4000) {
    return res.status(400).json({ error: 'message too long (4000 char max)' });
  }

  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    include: {
      messages: { orderBy: { createdAt: 'asc' } },
    },
  });

  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  const isFirstMessage = session.messages.length === 0;

  // Persist the user message before calling the AI service so a crash
  // mid-AI-call still leaves the user's question on disk.
  const userMessage = await prisma.message.create({
    data: { sessionId, role: 'user', content: message },
  });

  // Build short-term memory: prior turns + the new user message.
  const history = [
    ...session.messages.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: message },
  ];

  let aiResponse;
  try {
    aiResponse = await callAiService({
      session_id: sessionId,
      message,
      history,
    });
  } catch (err) {
    console.error('AI service call failed:', err);
    // Save a graceful fallback so the conversation isn't broken.
    const fallback = await prisma.message.create({
      data: {
        sessionId,
        role: 'assistant',
        content:
          "I couldn't reach the answer service just now. Please try again in a moment, or contact vendorservices@epic.com if this keeps happening.",
        metadata: { error: true, retrieval_miss: true } as any,
      },
    });
    return res.status(502).json({
      userMessage,
      assistantMessage: fallback,
      error: 'AI service unavailable',
    });
  }

  // Persist assistant message + citations in one transaction so we never
  // have an orphan assistant message without its grounding rows.
  const assistantMessage = await prisma.$transaction(async (tx) => {
    const created = await tx.message.create({
      data: {
        sessionId,
        role: 'assistant',
        content: aiResponse.response,
        metadata: {
          memory_used: aiResponse.memory_used,
          clarifying: aiResponse.clarifying,
          retrieval_miss: aiResponse.retrieval_miss,
        } as any,
      },
    });

    if (aiResponse.citations?.length) {
      await tx.messageCitation.createMany({
        data: aiResponse.citations.map((c) => ({
          messageId: created.id,
          faqEntryId: c.faq_id,
          score: c.score,
          rank: c.rank,
        })),
        skipDuplicates: true,
      });
    }

    return tx.message.findUnique({
      where: { id: created.id },
      include: {
        citations: {
          orderBy: { rank: 'asc' },
          include: {
            faqEntry: { select: { id: true, title: true, section: true, url: true } },
          },
        },
      },
    });
  });

  // Auto-name session from the first user message.
  const sessionName = isFirstMessage
    ? message.slice(0, 60) + (message.length > 60 ? '…' : '')
    : undefined;

  await prisma.session.update({
    where: { id: sessionId },
    data: {
      ...(sessionName ? { name: sessionName } : {}),
      updatedAt: new Date(),
    },
  });

  res.json({
    userMessage,
    assistantMessage,
    updatedSession: {
      id: sessionId,
      name: sessionName || session.name,
      updatedAt: new Date().toISOString(),
    },
  });
});

// Read all messages in a session
router.get('/:sessionId/messages', async (req: Request, res: Response) => {
  try {
    const prisma = getPrisma(req);
    const { sessionId } = req.params;
    const messages = await prisma.message.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'asc' },
      include: {
        citations: {
          orderBy: { rank: 'asc' },
          include: {
            faqEntry: { select: { id: true, title: true, section: true, url: true } },
          },
        },
      },
    });
    res.json(messages);
  } catch (err) {
    console.error('Error listing messages:', err);
    res.status(500).json({ error: 'Failed to list messages' });
  }
});

export default router;
