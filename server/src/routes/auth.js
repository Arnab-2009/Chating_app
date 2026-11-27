import express from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma.js';
import { pickAvatarColor, sanitizeUser } from '../lib/serializers.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = express.Router();

function normalizeOptional(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

router.post('/register', async (req, res) => {
  try {
    const rawUsername = typeof req.body.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const rawPassword = typeof req.body.password === 'string' ? req.body.password : '';
    const rawDisplayName = typeof req.body.displayName === 'string' ? req.body.displayName.trim() : '';
    const email = normalizeOptional(req.body.email)?.toLowerCase() || null;
    const phone = normalizeOptional(req.body.phone);
    const about = normalizeOptional(req.body.about) || 'Hey there! I am using PulseChat.';

    if (!rawUsername || rawUsername.length < 3 || !/^[a-z0-9_.-]+$/.test(rawUsername)) {
      return res.status(400).json({
        error: 'Username must be at least 3 characters and contain only letters, numbers, underscores, dots, or hyphens.',
      });
    }

    if (!rawPassword || rawPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    if (!email && !phone) {
      return res.status(400).json({ error: 'Please provide an email address or phone number.' });
    }

    const existingFilters = [{ username: rawUsername }];
    if (email) existingFilters.push({ email });
    if (phone) existingFilters.push({ phone });

    const existing = await prisma.user.findFirst({
      where: { OR: existingFilters },
    });

    if (existing) {
      if (existing.username === rawUsername) {
        return res.status(409).json({ error: 'Username is already taken.' });
      }
      if (email && existing.email === email) {
        return res.status(409).json({ error: 'Email is already registered.' });
      }
      return res.status(409).json({ error: 'Phone number is already registered.' });
    }

    const passwordHash = await bcrypt.hash(rawPassword, 10);
    const displayName = rawDisplayName || rawUsername;

    const user = await prisma.user.create({
      data: {
        username: rawUsername,
        email,
        phone,
        passwordHash,
        displayName,
        about,
        avatarColor: pickAvatarColor(rawUsername),
      },
    });

    const token = signToken(user);
    return res.status(201).json({
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Failed to register user.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const rawIdentifier = typeof req.body.identifier === 'string' ? req.body.identifier.trim() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!rawIdentifier || !password) {
      return res.status(400).json({ error: 'Identifier (username, email, or phone) and password are required.' });
    }

    const lowered = rawIdentifier.toLowerCase();
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { username: lowered },
          { email: lowered },
          { phone: rawIdentifier },
        ],
      },
    });

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    const token = signToken(user);
    return res.json({
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Failed to log in.' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  return res.json({ user: sanitizeUser(req.user) });
});

export default router;
