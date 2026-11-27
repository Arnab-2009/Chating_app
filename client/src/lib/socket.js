import { io } from 'socket.io-client';

const rawSocketUrl = (
  import.meta.env.VITE_SOCKET_URL ||
  import.meta.env.VITE_API_URL ||
  ''
)
  .trim()
  .replace(/\/+$/, '');

export function createChatSocket(token) {
  const targetUrl = rawSocketUrl || undefined;
  return io(targetUrl, {
    auth: { token },
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    transports: ['websocket', 'polling'],
  });
}
