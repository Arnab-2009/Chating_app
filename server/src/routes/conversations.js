import express from 'express';
import { prisma } from '../lib/prisma.js';
import { formatConversation, formatMessage } from '../lib/serializers.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.use(requireAuth);

async function buildConversationDto(conversation, currentUserId) {
  const [lastVisibleMessage, unreadCount] = await Promise.all([
    prisma.message.findFirst({
      where: {
        conversationId: conversation.id,
        deletions: { none: { userId: currentUserId } },
      },
      include: {
        sender: true,
        replyTo: { include: { sender: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.messageReceipt.count({
      where: {
        userId: currentUserId,
        readAt: null,
        message: {
          conversationId: conversation.id,
          deletions: { none: { userId: currentUserId } },
        },
      },
    }),
  ]);

  return formatConversation(conversation, currentUserId, unreadCount, lastVisibleMessage);
}

// List all conversations for current user
router.get('/', async (req, res) => {
  try {
    const conversations = await prisma.conversation.findMany({
      where: {
        participants: { some: { userId: req.user.id } },
      },
      include: {
        participants: {
          include: { user: true },
          orderBy: { joinedAt: 'asc' },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const formatted = await Promise.all(
      conversations.map((conv) => buildConversationDto(conv, req.user.id))
    );

    return res.json({ conversations: formatted });
  } catch (err) {
    console.error('List conversations error:', err);
    return res.status(500).json({ error: 'Failed to load conversations.' });
  }
});

// Create or get 1-on-1 chat, or create a group chat
router.post('/', async (req, res) => {
  try {
    const isGroup = Boolean(req.body.isGroup);

    if (!isGroup) {
      const participantId = typeof req.body.participantId === 'string' ? req.body.participantId.trim() : '';
      if (!participantId || participantId === req.user.id) {
        return res.status(400).json({ error: 'Valid participantId is required.' });
      }

      const targetUser = await prisma.user.findUnique({ where: { id: participantId } });
      if (!targetUser) {
        return res.status(404).json({ error: 'User not found.' });
      }

      const existingDirect = await prisma.conversation.findFirst({
        where: {
          isGroup: false,
          AND: [
            { participants: { some: { userId: req.user.id } } },
            { participants: { some: { userId: participantId } } },
          ],
        },
        include: {
          participants: {
            include: { user: true },
            orderBy: { joinedAt: 'asc' },
          },
        },
      });

      if (existingDirect && existingDirect.participants.length === 2) {
        const dto = await buildConversationDto(existingDirect, req.user.id);
        return res.json({ conversation: dto });
      }

      const created = await prisma.conversation.create({
        data: {
          isGroup: false,
          createdById: req.user.id,
          participants: {
            create: [
              { userId: req.user.id, role: 'MEMBER' },
              { userId: participantId, role: 'MEMBER' },
            ],
          },
        },
        include: {
          participants: {
            include: { user: true },
            orderBy: { joinedAt: 'asc' },
          },
        },
      });

      const io = req.app.get('io');
      if (io) {
        for (const p of created.participants) {
          const dtoForMember = await buildConversationDto(created, p.userId);
          io.to(`user:${p.userId}`).emit('conversation_created', { conversation: dtoForMember });
        }
      }

      const dto = await buildConversationDto(created, req.user.id);
      return res.status(201).json({ conversation: dto });
    }

    // Group creation
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : null;
    const rawIds = Array.isArray(req.body.participantIds) ? req.body.participantIds : [];
    const uniqueOtherIds = [...new Set(rawIds.filter((id) => typeof id === 'string' && id !== req.user.id))];

    if (!name) {
      return res.status(400).json({ error: 'Group name is required.' });
    }
    if (uniqueOtherIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one other member for the group.' });
    }

    const existingUsers = await prisma.user.findMany({
      where: { id: { in: uniqueOtherIds } },
      select: { id: true },
    });
    if (existingUsers.length !== uniqueOtherIds.length) {
      return res.status(400).json({ error: 'One or more selected participants do not exist.' });
    }

    const created = await prisma.conversation.create({
      data: {
        isGroup: true,
        name: name.slice(0, 60),
        description: description ? description.slice(0, 200) : null,
        createdById: req.user.id,
        participants: {
          create: [
            { userId: req.user.id, role: 'ADMIN' },
            ...uniqueOtherIds.map((userId) => ({ userId, role: 'MEMBER' })),
          ],
        },
      },
      include: {
        participants: {
          include: { user: true },
          orderBy: { joinedAt: 'asc' },
        },
      },
    });

    const io = req.app.get('io');
    if (io) {
      for (const p of created.participants) {
        const dtoForMember = await buildConversationDto(created, p.userId);
        io.to(`user:${p.userId}`).emit('conversation_created', { conversation: dtoForMember });
      }
    }

    const dto = await buildConversationDto(created, req.user.id);
    return res.status(201).json({ conversation: dto });
  } catch (err) {
    console.error('Create conversation error:', err);
    return res.status(500).json({ error: 'Failed to create conversation.' });
  }
});

// Get messages for a conversation
router.get('/:id/messages', async (req, res) => {
  try {
    const conversationId = req.params.id;
    const membership = await prisma.conversationParticipant.findUnique({
      where: {
        conversationId_userId: { conversationId, userId: req.user.id },
      },
    });

    if (!membership) {
      return res.status(403).json({ error: 'You are not a participant of this conversation.' });
    }

    const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 200);
    const before = typeof req.query.before === 'string' ? req.query.before : null;

    const messages = await prisma.message.findMany({
      where: {
        conversationId,
        deletions: { none: { userId: req.user.id } },
        ...(before ? { createdAt: { lt: new Date(before) } } : {}),
      },
      include: {
        sender: true,
        replyTo: { include: { sender: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return res.json({
      messages: messages.reverse().map(formatMessage),
    });
  } catch (err) {
    console.error('Get messages error:', err);
    return res.status(500).json({ error: 'Failed to fetch messages.' });
  }
});

// Add participant(s) to a group
router.post('/:id/participants', async (req, res) => {
  try {
    const conversationId = req.params.id;
    const conv = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { participants: true },
    });

    if (!conv || !conv.isGroup) {
      return res.status(404).json({ error: 'Group conversation not found.' });
    }

    const isMember = conv.participants.some((p) => p.userId === req.user.id);
    if (!isMember) {
      return res.status(403).json({ error: 'Forbidden.' });
    }

    const rawIds = Array.isArray(req.body.userIds) ? req.body.userIds : [];
    const existingSet = new Set(conv.participants.map((p) => p.userId));
    const toAdd = [...new Set(rawIds.filter((id) => typeof id === 'string' && !existingSet.has(id)))];

    if (toAdd.length === 0) {
      return res.status(400).json({ error: 'No new valid users to add.' });
    }

    await prisma.conversationParticipant.createMany({
      data: toAdd.map((userId) => ({ conversationId, userId, role: 'MEMBER' })),
    });

    const updated = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        participants: {
          include: { user: true },
          orderBy: { joinedAt: 'asc' },
        },
      },
    });

    const io = req.app.get('io');
    if (io) {
      for (const p of updated.participants) {
        const dtoForMember = await buildConversationDto(updated, p.userId);
        io.to(`user:${p.userId}`).emit('conversation_updated', { conversation: dtoForMember });
      }
    }

    const dto = await buildConversationDto(updated, req.user.id);
    return res.json({ conversation: dto });
  } catch (err) {
    console.error('Add participants error:', err);
    return res.status(500).json({ error: 'Failed to add participants.' });
  }
});

export default router;
