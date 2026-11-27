import express from 'express';
import { prisma } from '../lib/prisma.js';
import { sanitizeUser } from '../lib/serializers.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.use(requireAuth);

// Searchable user directory
router.get('/', async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const where = {
      id: { not: req.user.id },
      ...(search
        ? {
            OR: [
              { username: { contains: search.toLowerCase() } },
              { displayName: { contains: search } },
              { phone: { contains: search } },
              { email: { contains: search.toLowerCase() } },
            ],
          }
        : {}),
    };

    const users = await prisma.user.findMany({
      where,
      orderBy: [{ isOnline: 'desc' }, { displayName: 'asc' }],
      take: 50,
    });

    return res.json({ users: users.map(sanitizeUser) });
  } catch (err) {
    console.error('List users error:', err);
    return res.status(500).json({ error: 'Failed to load user directory.' });
  }
});

// Update current user's profile
router.patch('/me', async (req, res) => {
  try {
    const data = {};
    if (typeof req.body.displayName === 'string' && req.body.displayName.trim()) {
      data.displayName = req.body.displayName.trim().slice(0, 60);
    }
    if (typeof req.body.about === 'string') {
      data.about = req.body.about.trim().slice(0, 140) || 'Hey there! I am using PulseChat.';
    }
    if (req.body.avatarUrl === null || typeof req.body.avatarUrl === 'string') {
      data.avatarUrl = req.body.avatarUrl;
    }
    if (typeof req.body.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.avatarColor)) {
      data.avatarColor = req.body.avatarColor;
    }

    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data,
    });

    const io = req.app.get('io');
    if (io) {
      io.emit('user_profile_updated', { user: sanitizeUser(updated) });
    }

    return res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    console.error('Update profile error:', err);
    return res.status(500).json({ error: 'Failed to update profile.' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }
    return res.json({ user: sanitizeUser(user) });
  } catch (err) {
    console.error('Get user error:', err);
    return res.status(500).json({ error: 'Failed to load user.' });
  }
});

export default router;
