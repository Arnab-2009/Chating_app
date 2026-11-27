import { Server } from 'socket.io';
import { isOriginAllowed } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { formatMessage } from '../lib/serializers.js';
import { verifyToken } from '../middleware/auth.js';

export function setupSocketIO(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin not allowed by CORS: ${origin}`));
      },
      credentials: true,
    },
    pingInterval: 20000,
    pingTimeout: 25000,
  });

  // Map<userId, Set<socketId>>
  const onlineSockets = new Map();

  function isUserOnline(userId) {
    const sockets = onlineSockets.get(userId);
    return Boolean(sockets && sockets.size > 0);
  }

  io.use(async (socket, next) => {
    try {
      const authToken = socket.handshake.auth?.token;
      const headerToken = socket.handshake.headers?.authorization?.startsWith('Bearer ')
        ? socket.handshake.headers.authorization.slice(7).trim()
        : null;
      const token = authToken || headerToken;

      if (!token) {
        return next(new Error('Unauthorized: missing token'));
      }

      const payload = verifyToken(token);
      const user = await prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user) {
        return next(new Error('Unauthorized: user not found'));
      }

      socket.userId = user.id;
      socket.user = user;
      return next();
    } catch {
      return next(new Error('Unauthorized: invalid token'));
    }
  });

  async function syncPendingDeliveriesForUser(userId) {
    const pendingReceipts = await prisma.messageReceipt.findMany({
      where: {
        userId,
        deliveredAt: null,
      },
      include: {
        message: {
          select: {
            id: true,
            conversationId: true,
            senderId: true,
            status: true,
          },
        },
      },
    });

    if (pendingReceipts.length === 0) return;

    const now = new Date();
    await prisma.messageReceipt.updateMany({
      where: {
        id: { in: pendingReceipts.map((r) => r.id) },
      },
      data: { deliveredAt: now },
    });

    const uniqueMessages = new Map();
    for (const receipt of pendingReceipts) {
      uniqueMessages.set(receipt.message.id, receipt.message);
    }

    for (const msg of uniqueMessages.values()) {
      if (msg.status === 'READ') continue;
      const undeliveredCount = await prisma.messageReceipt.count({
        where: {
          messageId: msg.id,
          deliveredAt: null,
        },
      });

      if (undeliveredCount === 0 && msg.status !== 'DELIVERED') {
        await prisma.message.update({
          where: { id: msg.id },
          data: { status: 'DELIVERED' },
        });
        io.to(`conv:${msg.conversationId}`)
          .to(`user:${msg.senderId}`)
          .emit('message_status_updated', {
            conversationId: msg.conversationId,
            messageId: msg.id,
            status: 'DELIVERED',
          });
      }
    }
  }

  io.on('connection', (socket) => {
    const userId = socket.userId;

    // Join personal room synchronously
    socket.join(`user:${userId}`);

    // Track active socket synchronously
    let userSet = onlineSockets.get(userId);
    const wasOffline = !userSet || userSet.size === 0;
    if (!userSet) {
      userSet = new Set();
      onlineSockets.set(userId, userSet);
    }
    userSet.add(socket.id);

    const readyPromise = (async () => {
      try {
        // Join all user's existing conversation rooms
        const memberships = await prisma.conversationParticipant.findMany({
          where: { userId },
          select: { conversationId: true },
        });
        for (const m of memberships) {
          socket.join(`conv:${m.conversationId}`);
        }

        if (wasOffline) {
          const now = new Date();
          await prisma.user.update({
            where: { id: userId },
            data: { isOnline: true, lastSeen: now },
          });
          io.emit('user_status', {
            userId,
            isOnline: true,
            lastSeen: now.toISOString(),
          });
        }

        // Mark messages sent while user was offline as DELIVERED
        await syncPendingDeliveriesForUser(userId);
      } catch (err) {
        console.error('Socket connection initialization error:', err);
      }
    })();

    // Explicit join_room event
    socket.on('join_room', async (payload = {}, ack) => {
      await readyPromise;
      try {
        const conversationId = typeof payload === 'string' ? payload : payload.conversationId;
        if (!conversationId) {
          if (typeof ack === 'function') ack({ ok: false, error: 'conversationId is required' });
          return;
        }

        const membership = await prisma.conversationParticipant.findUnique({
          where: {
            conversationId_userId: { conversationId, userId },
          },
        });

        if (!membership) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Not a conversation participant' });
          return;
        }

        socket.join(`conv:${conversationId}`);
        if (typeof ack === 'function') ack({ ok: true, conversationId });
      } catch (err) {
        console.error('join_room error:', err);
        if (typeof ack === 'function') ack({ ok: false, error: 'Failed to join room' });
      }
    });

    // Real-time message sending with persistence & delivery receipts
    socket.on('send_message', async (payload = {}, ack) => {
      try {
        const {
          conversationId,
          content,
          type = 'TEXT',
          fileUrl = null,
          fileName = null,
          fileSize = null,
          mimeType = null,
          replyToId = null,
          tempId = null,
        } = payload;

        if (!conversationId) {
          if (typeof ack === 'function') ack({ ok: false, error: 'conversationId is required' });
          return;
        }

        const trimmedContent = typeof content === 'string' ? content.trim() : '';
        if (!trimmedContent && !fileUrl) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Message content or attachment is required' });
          return;
        }

        const participants = await prisma.conversationParticipant.findMany({
          where: { conversationId },
          select: { userId: true },
        });

        const isMember = participants.some((p) => p.userId === userId);
        if (!isMember) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Not a conversation participant' });
          return;
        }

        // Ensure sender socket is in room
        socket.join(`conv:${conversationId}`);

        const now = new Date();
        const otherRecipients = participants.filter((p) => p.userId !== userId);
        const allOthersOnline =
          otherRecipients.length > 0 && otherRecipients.every((p) => isUserOnline(p.userId));
        const initialStatus = allOthersOnline ? 'DELIVERED' : 'SENT';

        const created = await prisma.message.create({
          data: {
            conversationId,
            senderId: userId,
            content: trimmedContent || null,
            type: ['TEXT', 'IMAGE', 'FILE'].includes(type) ? type : 'TEXT',
            fileUrl,
            fileName,
            fileSize: typeof fileSize === 'number' ? fileSize : null,
            mimeType,
            replyToId: replyToId || null,
            status: initialStatus,
            receipts: {
              create: otherRecipients.map((p) => ({
                userId: p.userId,
                deliveredAt: isUserOnline(p.userId) ? now : null,
              })),
            },
          },
          include: {
            sender: true,
            replyTo: { include: { sender: true } },
          },
        });

        await prisma.conversation.update({
          where: { id: conversationId },
          data: { updatedAt: now },
        });

        const formatted = formatMessage(created);

        // Emit once per connected socket across the conversation room & personal user rooms
        let target = io.to(`conv:${conversationId}`);
        for (const p of participants) {
          target = target.to(`user:${p.userId}`);
        }
        target.emit('receive_message', {
          message: formatted,
          tempId,
        });

        if (typeof ack === 'function') {
          ack({ ok: true, message: formatted, tempId });
        }
      } catch (err) {
        console.error('send_message error:', err);
        if (typeof ack === 'function') ack({ ok: false, error: 'Failed to send message' });
      }
    });

    // Live typing indicator
    socket.on('typing', (payload = {}) => {
      const { conversationId, isTyping } = payload;
      if (!conversationId) return;
      socket.to(`conv:${conversationId}`).emit('typing', {
        conversationId,
        userId,
        username: socket.user.username,
        displayName: socket.user.displayName,
        isTyping: Boolean(isTyping),
      });
    });

    // Read receipts
    socket.on('message_read', async (payload = {}, ack) => {
      try {
        const { conversationId, messageIds } = payload;
        if (!conversationId) {
          if (typeof ack === 'function') ack({ ok: false, error: 'conversationId is required' });
          return;
        }

        const membership = await prisma.conversationParticipant.findUnique({
          where: {
            conversationId_userId: { conversationId, userId },
          },
        });

        if (!membership) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Forbidden' });
          return;
        }

        const unreadReceipts = await prisma.messageReceipt.findMany({
          where: {
            userId,
            readAt: null,
            message: {
              conversationId,
              ...(Array.isArray(messageIds) && messageIds.length > 0
                ? { id: { in: messageIds } }
                : {}),
            },
          },
          include: {
            message: {
              select: { id: true, senderId: true, status: true },
            },
          },
        });

        const now = new Date();
        await prisma.conversationParticipant.update({
          where: {
            conversationId_userId: { conversationId, userId },
          },
          data: { lastReadAt: now },
        });

        if (unreadReceipts.length === 0) {
          if (typeof ack === 'function') ack({ ok: true, readMessageIds: [] });
          return;
        }

        const receiptIds = unreadReceipts.map((r) => r.id);
        await prisma.messageReceipt.updateMany({
          where: { id: { in: receiptIds } },
          data: { readAt: now, deliveredAt: now },
        });

        const affectedMessageIds = [...new Set(unreadReceipts.map((r) => r.message.id))];
        const senderIds = [...new Set(unreadReceipts.map((r) => r.message.senderId))];
        const fullyReadIds = [];

        for (const msgId of affectedMessageIds) {
          const unreadLeft = await prisma.messageReceipt.count({
            where: {
              messageId: msgId,
              readAt: null,
            },
          });

          if (unreadLeft === 0) {
            fullyReadIds.push(msgId);
          }
        }

        if (fullyReadIds.length > 0) {
          await prisma.message.updateMany({
            where: { id: { in: fullyReadIds } },
            data: { status: 'READ' },
          });
        }

        let target = io.to(`conv:${conversationId}`);
        for (const sId of senderIds) {
          target = target.to(`user:${sId}`);
        }
        target.emit('message_read', {
          conversationId,
          readerId: userId,
          messageIds: affectedMessageIds,
          readMessageIds: fullyReadIds,
          readAt: now.toISOString(),
        });

        if (typeof ack === 'function') {
          ack({ ok: true, readMessageIds: fullyReadIds });
        }
      } catch (err) {
        console.error('message_read error:', err);
        if (typeof ack === 'function') ack({ ok: false, error: 'Failed to mark messages read' });
      }
    });

    // Presence query helper
    socket.on('user_status', async (payload = {}, ack) => {
      const targetUserId = payload?.userId;
      if (!targetUserId) return;
      try {
        const targetUser = await prisma.user.findUnique({
          where: { id: targetUserId },
          select: { id: true, isOnline: true, lastSeen: true },
        });
        if (targetUser && typeof ack === 'function') {
          ack({
            ok: true,
            userId: targetUser.id,
            isOnline: isUserOnline(targetUser.id) || targetUser.isOnline,
            lastSeen: targetUser.lastSeen,
          });
        }
      } catch {
        if (typeof ack === 'function') ack({ ok: false });
      }
    });

    socket.on('disconnect', async () => {
      const currentSet = onlineSockets.get(userId);
      if (currentSet) {
        currentSet.delete(socket.id);
        if (currentSet.size === 0) {
          onlineSockets.delete(userId);
          const now = new Date();
          try {
            await prisma.user.update({
              where: { id: userId },
              data: { isOnline: false, lastSeen: now },
            });
            io.emit('user_status', {
              userId,
              isOnline: false,
              lastSeen: now.toISOString(),
            });
          } catch (err) {
            console.error('Disconnect presence update error:', err);
          }
        }
      }
    });
  });

  return io;
}
