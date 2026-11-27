import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { env, isOriginAllowed } from './config/env.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import conversationRoutes from './routes/conversations.js';
import messageRoutes from './routes/messages.js';
import uploadRoutes from './routes/upload.js';
import { setupSocketIO } from './socket/index.js';

export function createServerApp() {
  const app = express();
  const httpServer = http.createServer(app);

  app.set('trust proxy', 1);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin not allowed by CORS: ${origin}`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '10mb' }));
  app.use('/uploads', express.static(env.uploadsDir));

  app.get('/', (_req, res) => {
    res.json({ ok: true, service: 'pulsechat-server', health: '/api/health' });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'pulsechat-server', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/messages', messageRoutes);
  app.use('/api/upload', uploadRoutes);

  const io = setupSocketIO(httpServer);
  app.set('io', io);

  return { app, httpServer, io };
}
