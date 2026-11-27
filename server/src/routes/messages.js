import express from 'express';
import { prisma } from '../lib/prisma.js';
import { formatMessage } from '../lib/serializers.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.use(requireAuth);

router.delete('/:id', async (req, res) => {
  try {
    const messageId = req.params.id;
    const scope = req.query.scope === 'everyone' ? 'everyone' : 'me';

    const message = await prisma.message.findUnique({
      where: { id: messageId },
      include: {
        sender: true,
        replyTo: { include: { sender: true } },
      },
    });

    if (!message) {
      return res.status(404).json({ error: 'Message not found.' });
    }

    const membership = await prisma.conversationParticipant.findUnique({
      where: {
        conversationId_userId: {
          conversationId: message.conversationId,
          userId: req.user.id,
        },
      },
    });

    if (!membership) {
      return res.status(403).json({ error: 'Forbidden.' });
    }

    const io = req.app.get('io');

    if (scope === 'everyone') {
      if (message.senderId !== req.user.id) {
        return res.status(403).json({ error: 'Only the sender can delete a message for everyone.' });
      }

      const updated = await prisma.message.update({
        where: { id: messageId },
        data: {
          deletedForEveryone: true,
          content: null,
          fileUrl: null,
          fileName: null,
          fileSize: null,
          mimeType: null,
        },
        include: {
          sender: true,
          replyTo: { include: { sender: true } },
        },
      });

      const formatted = formatMessage(updated);
      if (io) {
        io.to(`conv:${message.conversationId}`).emit('message_deleted', {
          conversationId: message.conversationId,
          messageId,
          scope: 'everyone',
          message: formatted,
        });
      }

      return res.json({ deleted: true, scope: 'everyone', message: formatted });
    }

    // Delete for me
    await prisma.messageDeletion.upsert({
      where: {
        messageId_userId: { messageId, userId: req.user.id },
      },
      create: { messageId, userId: req.user.id },
      update: {},
    });

    if (io) {
      io.to(`user:${req.user.id}`).emit('message_deleted', {
        conversationId: message.conversationId,
        messageId,
        scope: 'me',
      });
    }

    return res.json({ deleted: true, scope: 'me', messageId });
  } catch (err) {
    console.error('Delete message error:', err);
    return res.status(500).json({ error: 'Failed to delete message.' });
  }
});

export default router;
