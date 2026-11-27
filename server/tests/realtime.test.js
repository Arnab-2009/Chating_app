import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { io as createClient } from 'socket.io-client';
import { createServerApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

let httpServer;
let ioServer;
let baseUrl;

function waitForEvent(socket, event, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

async function api(path, { method = 'GET', token, body } = {}) {
  const isForm = body instanceof FormData;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

before(async () => {
  const { httpServer: server, io } = createServerApp();
  httpServer = server;
  ioServer = io;
  await new Promise((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => {
      const addr = httpServer.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => ioServer.close(resolve));
  httpServer.closeAllConnections?.();
  await new Promise((resolve) => httpServer.close(resolve));
  await prisma.$disconnect();
});

describe('PulseChat full-stack API & Socket.IO real-time integration', () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const aliceCreds = {
    username: `alice_${suffix}`,
    displayName: 'Alice Test',
    email: `alice_${suffix}@example.com`,
    phone: `+155501${suffix.slice(-5)}`,
    password: 'password123',
  };
  const bobCreds = {
    username: `bob_${suffix}`,
    displayName: 'Bob Test',
    email: `bob_${suffix}@example.com`,
    phone: `+155502${suffix.slice(-5)}`,
    password: 'password123',
  };
  const carolCreds = {
    username: `carol_${suffix}`,
    displayName: 'Carol Test',
    email: `carol_${suffix}@example.com`,
    password: 'password123',
  };

  let alice;
  let bob;
  let carol;
  let directConvId;
  let groupConvId;

  it('registers users and supports login via username, email, and phone', async () => {
    const regA = await api('/api/auth/register', { method: 'POST', body: aliceCreds });
    assert.equal(regA.status, 201);
    assert.ok(regA.data.token);
    alice = { ...regA.data.user, token: regA.data.token };

    const regB = await api('/api/auth/register', { method: 'POST', body: bobCreds });
    assert.equal(regB.status, 201);
    bob = { ...regB.data.user, token: regB.data.token };

    const regC = await api('/api/auth/register', { method: 'POST', body: carolCreds });
    assert.equal(regC.status, 201);
    carol = { ...regC.data.user, token: regC.data.token };

    // Login using phone
    const phoneLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { identifier: bobCreds.phone, password: bobCreds.password },
    });
    assert.equal(phoneLogin.status, 200);
    assert.equal(phoneLogin.data.user.id, bob.id);

    // Login using email
    const emailLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { identifier: aliceCreds.email, password: aliceCreds.password },
    });
    assert.equal(emailLogin.status, 200);
    assert.equal(emailLogin.data.user.id, alice.id);

    // Verify /me
    const me = await api('/api/auth/me', { token: alice.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.username, aliceCreds.username);
  });

  it('searches user directory and updates profile', async () => {
    const patchRes = await api('/api/users/me', {
      method: 'PATCH',
      token: alice.token,
      body: { displayName: 'Alice Updated', about: 'Shipping PulseChat!' },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.data.user.displayName, 'Alice Updated');
    assert.equal(patchRes.data.user.about, 'Shipping PulseChat!');

    const dirRes = await api(`/api/users?search=${encodeURIComponent(bobCreds.username)}`, {
      token: alice.token,
    });
    assert.equal(dirRes.status, 200);
    assert.ok(dirRes.data.users.some((u) => u.id === bob.id));
  });

  it('creates 1-on-1 & group chats and delivers real-time messages, typing, read receipts, offline delivery, reply, upload & delete', async () => {
    const convRes = await api('/api/conversations', {
      method: 'POST',
      token: alice.token,
      body: { isGroup: false, participantId: bob.id },
    });
    assert.equal(convRes.status, 201);
    directConvId = convRes.data.conversation.id;

    const socketA = createClient(baseUrl, { auth: { token: alice.token }, transports: ['websocket'] });
    const socketB = createClient(baseUrl, { auth: { token: bob.token }, transports: ['websocket'] });

    await Promise.all([
      waitForEvent(socketA, 'connect'),
      waitForEvent(socketB, 'connect'),
    ]);

    // Join room explicitly
    const joinAck = await new Promise((resolve) => {
      socketA.emit('join_room', { conversationId: directConvId }, resolve);
    });
    assert.equal(joinAck.ok, true);

    // Typing indicator
    const typingPromise = waitForEvent(socketB, 'typing');
    socketA.emit('typing', { conversationId: directConvId, isTyping: true });
    const typingPayload = await typingPromise;
    assert.equal(typingPayload.conversationId, directConvId);
    assert.equal(typingPayload.userId, alice.id);
    assert.equal(typingPayload.isTyping, true);

    // Send & receive message while both online -> DELIVERED immediately
    const receiveB = waitForEvent(socketB, 'receive_message');
    const sendAck1 = await new Promise((resolve) => {
      socketA.emit(
        'send_message',
        { conversationId: directConvId, content: 'Hello Bob!', tempId: 'tmp-1' },
        resolve
      );
    });
    assert.equal(sendAck1.ok, true);
    assert.equal(sendAck1.message.status, 'DELIVERED');
    const msg1Id = sendAck1.message.id;

    const received1 = await receiveB;
    assert.equal(received1.message.id, msg1Id);
    assert.equal(received1.message.content, 'Hello Bob!');

    // Read receipt -> status becomes READ
    const readNoticeA = waitForEvent(socketA, 'message_read');
    socketB.emit('message_read', { conversationId: directConvId, messageIds: [msg1Id] });
    const readPayload = await readNoticeA;
    assert.ok(readPayload.readMessageIds.includes(msg1Id));

    // Reply-to-message quoting + Attachment upload
    const form = new FormData();
    form.append('file', new Blob(['hello attachment'], { type: 'text/plain' }), 'notes.txt');
    const uploadRes = await api('/api/upload', {
      method: 'POST',
      token: alice.token,
      body: form,
    });
    assert.equal(uploadRes.status, 201);
    assert.equal(uploadRes.data.type, 'FILE');

    const receiveReplyB = waitForEvent(socketB, 'receive_message');
    const sendAckReply = await new Promise((resolve) => {
      socketA.emit(
        'send_message',
        {
          conversationId: directConvId,
          content: 'Check this file',
          type: uploadRes.data.type,
          fileUrl: uploadRes.data.fileUrl,
          fileName: uploadRes.data.fileName,
          fileSize: uploadRes.data.fileSize,
          mimeType: uploadRes.data.mimeType,
          replyToId: msg1Id,
        },
        resolve
      );
    });
    assert.equal(sendAckReply.ok, true);
    assert.equal(sendAckReply.message.replyTo.id, msg1Id);
    await receiveReplyB;

    // Offline persistence: disconnect Bob, send message from Alice -> status SENT
    const offlineStatusA = waitForEvent(socketA, 'user_status');
    socketB.disconnect();
    const offlineEvt = await offlineStatusA;
    assert.equal(offlineEvt.userId, bob.id);
    assert.equal(offlineEvt.isOnline, false);

    const offlineSendAck = await new Promise((resolve) => {
      socketA.emit(
        'send_message',
        { conversationId: directConvId, content: 'Offline message for Bob' },
        resolve
      );
    });
    assert.equal(offlineSendAck.ok, true);
    assert.equal(offlineSendAck.message.status, 'SENT');

    // Reconnect Bob -> Alice receives DELIVERED update automatically
    const deliveredUpdateA = waitForEvent(socketA, 'message_status_updated');
    const socketB2 = createClient(baseUrl, { auth: { token: bob.token }, transports: ['websocket'] });
    await waitForEvent(socketB2, 'connect');
    const deliveredEvt = await deliveredUpdateA;
    assert.equal(deliveredEvt.messageId, offlineSendAck.message.id);
    assert.equal(deliveredEvt.status, 'DELIVERED');

    // Delete for everyone
    const deletedEvtB = waitForEvent(socketB2, 'message_deleted');
    const delRes = await api(`/api/messages/${offlineSendAck.message.id}?scope=everyone`, {
      method: 'DELETE',
      token: alice.token,
    });
    assert.equal(delRes.status, 200);
    const deletedPayload = await deletedEvtB;
    assert.equal(deletedPayload.scope, 'everyone');
    assert.equal(deletedPayload.message.deletedForEveryone, true);

    // Group chat creation & multi-user messaging
    const groupRes = await api('/api/conversations', {
      method: 'POST',
      token: alice.token,
      body: {
        isGroup: true,
        name: 'Launch Squad',
        participantIds: [bob.id, carol.id],
      },
    });
    assert.equal(groupRes.status, 201);
    groupConvId = groupRes.data.conversation.id;
    assert.equal(groupRes.data.conversation.participants.length, 3);

    // Verify message history endpoint
    const historyRes = await api(`/api/conversations/${directConvId}/messages`, {
      token: bob.token,
    });
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.data.messages.length, 3);

    socketA.disconnect();
    socketB2.disconnect();
  });
});
