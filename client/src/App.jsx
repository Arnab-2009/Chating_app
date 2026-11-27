import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { apiRequest } from './lib/api.js';
import { createChatSocket } from './lib/socket.js';
import AuthScreen from './components/AuthScreen.jsx';
import Sidebar from './components/Sidebar.jsx';
import ChatWindow from './components/ChatWindow.jsx';
import {
  GroupInfoModal,
  ImageLightbox,
  NewChatModal,
  NewGroupModal,
  ProfileModal,
} from './components/Modals.jsx';

function MessengerShell() {
  const { user, token, loading } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messagesByConv, setMessagesByConv] = useState({});
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [typingMap, setTypingMap] = useState({}); // { [convId]: Array<{ userId, displayName }> }
  const [socketConnected, setSocketConnected] = useState(false);

  // Modals
  const [showNewChat, setShowNewChat] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [groupInfoConv, setGroupInfoConv] = useState(null);
  const [lightboxImage, setLightboxImage] = useState(null);

  const socketRef = useRef(null);
  const activeConvIdRef = useRef(null);
  activeConvIdRef.current = activeConversationId;

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const loadConversations = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiRequest('/api/conversations');
      setConversations(data.conversations || []);
    } catch {
      // Ignore transient network errors; reconnect handler retries
    }
  }, [token]);

  const loadMessages = useCallback(async (conversationId) => {
    if (!conversationId) return;
    setLoadingMessages(true);
    try {
      const data = await apiRequest(`/api/conversations/${conversationId}/messages`);
      setMessagesByConv((prev) => ({
        ...prev,
        [conversationId]: data.messages || [],
      }));
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  const markConversationRead = useCallback((conversationId, messageIds) => {
    if (!conversationId || !socketRef.current?.connected) return;
    socketRef.current.emit('message_read', { conversationId, messageIds });
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))
    );
  }, []);

  // Connect Socket.IO when authenticated
  useEffect(() => {
    if (!token || !user) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setSocketConnected(false);
      setConversations([]);
      setMessagesByConv({});
      setActiveConversationId(null);
      return undefined;
    }

    loadConversations();

    const socket = createChatSocket(token);
    socketRef.current = socket;

    socket.on('connect', () => {
      setSocketConnected(true);
      loadConversations();
      const openId = activeConvIdRef.current;
      if (openId) {
        socket.emit('join_room', { conversationId: openId });
        loadMessages(openId).then(() => markConversationRead(openId));
      }
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    socket.on('receive_message', ({ message, tempId }) => {
      if (!message) return;
      const convId = message.conversationId;

      setMessagesByConv((prev) => {
        const existing = prev[convId] || [];
        // Replace optimistic temp message or append if not already present
        const hasTemp = tempId && existing.some((m) => m.id === tempId);
        let nextList;
        if (hasTemp) {
          nextList = existing.map((m) => (m.id === tempId ? message : m));
        } else if (existing.some((m) => m.id === message.id)) {
          nextList = existing.map((m) => (m.id === message.id ? message : m));
        } else {
          nextList = [...existing, message];
        }
        return { ...prev, [convId]: nextList };
      });

      const isCurrentlyOpen =
        activeConvIdRef.current === convId && document.visibilityState !== 'hidden';
      const isFromOther = message.senderId !== user.id;

      if (isCurrentlyOpen && isFromOther) {
        socket.emit('message_read', {
          conversationId: convId,
          messageIds: [message.id],
        });
      }

      setConversations((prev) => {
        const exists = prev.some((c) => c.id === convId);
        if (!exists) {
          loadConversations();
          return prev;
        }
        const updated = prev.map((c) => {
          if (c.id !== convId) return c;
          const nextUnread =
            isFromOther && !isCurrentlyOpen ? (c.unreadCount || 0) + 1 : 0;
          return {
            ...c,
            lastMessage: message,
            updatedAt: message.createdAt,
            unreadCount: nextUnread,
          };
        });
        return updated.sort(
          (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)
        );
      });
    });

    socket.on('message_status_updated', ({ conversationId, messageId, status }) => {
      setMessagesByConv((prev) => {
        const list = prev[conversationId];
        if (!list) return prev;
        return {
          ...prev,
          [conversationId]: list.map((m) =>
            m.id === messageId && m.status !== 'READ' ? { ...m, status } : m
          ),
        };
      });
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId && c.lastMessage?.id === messageId && c.lastMessage.status !== 'READ'
            ? { ...c, lastMessage: { ...c.lastMessage, status } }
            : c
        )
      );
    });

    socket.on('message_read', ({ conversationId, readMessageIds }) => {
      if (!Array.isArray(readMessageIds) || readMessageIds.length === 0) return;
      const readSet = new Set(readMessageIds);

      setMessagesByConv((prev) => {
        const list = prev[conversationId];
        if (!list) return prev;
        return {
          ...prev,
          [conversationId]: list.map((m) =>
            readSet.has(m.id) ? { ...m, status: 'READ' } : m
          ),
        };
      });

      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId && c.lastMessage && readSet.has(c.lastMessage.id)
            ? { ...c, lastMessage: { ...c.lastMessage, status: 'READ' } }
            : c
        )
      );
    });

    socket.on('typing', ({ conversationId, userId: typingUserId, displayName, isTyping }) => {
      if (typingUserId === user.id) return;
      setTypingMap((prev) => {
        const current = prev[conversationId] || [];
        const filtered = current.filter((item) => item.userId !== typingUserId);
        const next = isTyping
          ? [...filtered, { userId: typingUserId, displayName: displayName || 'User' }]
          : filtered;
        return { ...prev, [conversationId]: next };
      });
    });

    socket.on('user_status', ({ userId: targetId, isOnline, lastSeen }) => {
      setConversations((prev) =>
        prev.map((conv) => ({
          ...conv,
          otherUser:
            conv.otherUser && conv.otherUser.id === targetId
              ? { ...conv.otherUser, isOnline, lastSeen }
              : conv.otherUser,
          participants: (conv.participants || []).map((p) =>
            p.userId === targetId && p.user
              ? { ...p, user: { ...p.user, isOnline, lastSeen } }
              : p
          ),
        }))
      );
    });

    socket.on('user_profile_updated', ({ user: updatedUser }) => {
      if (!updatedUser) return;
      setConversations((prev) =>
        prev.map((conv) => {
          const isOther = !conv.isGroup && conv.otherUser?.id === updatedUser.id;
          return {
            ...conv,
            name: isOther ? updatedUser.displayName : conv.name,
            avatarUrl: isOther ? updatedUser.avatarUrl : conv.avatarUrl,
            avatarColor: isOther ? updatedUser.avatarColor : conv.avatarColor,
            otherUser: isOther ? updatedUser : conv.otherUser,
            participants: (conv.participants || []).map((p) =>
              p.userId === updatedUser.id ? { ...p, user: updatedUser } : p
            ),
          };
        })
      );
    });

    socket.on('conversation_created', ({ conversation }) => {
      if (!conversation) return;
      socket.emit('join_room', { conversationId: conversation.id });
      setConversations((prev) => {
        if (prev.some((c) => c.id === conversation.id)) return prev;
        return [conversation, ...prev];
      });
    });

    socket.on('conversation_updated', ({ conversation }) => {
      if (!conversation) return;
      socket.emit('join_room', { conversationId: conversation.id });
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conversation.id);
        return exists
          ? prev.map((c) => (c.id === conversation.id ? { ...c, ...conversation } : c))
          : [conversation, ...prev];
      });
      setGroupInfoConv((prev) => (prev?.id === conversation.id ? conversation : prev));
    });

    socket.on('message_deleted', ({ conversationId, messageId, scope, message }) => {
      setMessagesByConv((prev) => {
        const list = prev[conversationId];
        if (!list) return prev;
        const nextList =
          scope === 'everyone' && message
            ? list.map((m) => (m.id === messageId ? message : m))
            : list.filter((m) => m.id !== messageId);
        return { ...prev, [conversationId]: nextList };
      });
      loadConversations();
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, user?.id, loadConversations, loadMessages, markConversationRead]);

  // Mark open chat read when tab regains focus
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && activeConvIdRef.current) {
        markConversationRead(activeConvIdRef.current);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [markConversationRead]);

  // Capacitor Android hardware back button + Browser history back navigation on mobile
  useEffect(() => {
    const onPopState = () => {
      setActiveConversationId(null);
    };
    window.addEventListener('popstate', onPopState);

    let capListener;
    CapApp.addListener('backButton', ({ canGoBack }) => {
      if (lightboxImage) {
        setLightboxImage(null);
      } else if (activeConvIdRef.current) {
        setActiveConversationId(null);
      } else if (canGoBack) {
        window.history.back();
      } else {
        CapApp.exitApp();
      }
    }).then((handle) => {
      capListener = handle;
    }).catch(() => {});

    return () => {
      window.removeEventListener('popstate', onPopState);
      capListener?.remove?.();
    };
  }, [lightboxImage]);

  const handleSelectConversation = useCallback(
    async (conv) => {
      if (!conv) return;
      if (window.innerWidth < 768 && activeConvIdRef.current !== conv.id) {
        window.history.pushState({ convId: conv.id }, '');
      }
      setActiveConversationId(conv.id);
      socketRef.current?.emit('join_room', { conversationId: conv.id });
      await loadMessages(conv.id);
      markConversationRead(conv.id);
    },
    [loadMessages, markConversationRead]
  );

  const handleBackMobile = useCallback(() => {
    setActiveConversationId(null);
  }, []);

  const handleStartDirectChat = useCallback(
    async (targetUser) => {
      setShowNewChat(false);
      const data = await apiRequest('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ isGroup: false, participantId: targetUser.id }),
      });
      const conv = data.conversation;
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conv.id);
        return exists ? prev : [conv, ...prev];
      });
      await handleSelectConversation(conv);
    },
    [handleSelectConversation]
  );

  const handleGroupCreated = useCallback(
    async (conv) => {
      setShowNewGroup(false);
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conv.id);
        return exists ? prev : [conv, ...prev];
      });
      await handleSelectConversation(conv);
    },
    [handleSelectConversation]
  );

  const handleSendMessage = useCallback(
    async (payload) => {
      const { conversationId, replyToSnapshot, ...rest } = payload;
      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const optimisticMsg = {
        id: tempId,
        conversationId,
        senderId: user.id,
        sender: user,
        content: rest.content || null,
        type: rest.type || 'TEXT',
        fileUrl: rest.fileUrl || null,
        fileName: rest.fileName || null,
        fileSize: rest.fileSize || null,
        mimeType: rest.mimeType || null,
        replyToId: rest.replyToId || null,
        replyTo: replyToSnapshot
          ? {
              id: replyToSnapshot.id,
              senderId: replyToSnapshot.senderId,
              senderName: replyToSnapshot.sender?.displayName || 'User',
              content: replyToSnapshot.content,
              type: replyToSnapshot.type,
              fileName: replyToSnapshot.fileName,
              deletedForEveryone: false,
            }
          : null,
        status: 'SENDING',
        deletedForEveryone: false,
        createdAt: new Date().toISOString(),
      };

      setMessagesByConv((prev) => ({
        ...prev,
        [conversationId]: [...(prev[conversationId] || []), optimisticMsg],
      }));

      setConversations((prev) =>
        prev
          .map((c) =>
            c.id === conversationId
              ? { ...c, lastMessage: optimisticMsg, updatedAt: optimisticMsg.createdAt }
              : c
          )
          .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
      );

      return new Promise((resolve) => {
        socketRef.current?.emit(
          'send_message',
          { conversationId, ...rest, tempId },
          (ack) => {
            if (ack?.ok && ack.message) {
              setMessagesByConv((prev) => {
                const list = prev[conversationId] || [];
                const replaced = list.some((m) => m.id === tempId)
                  ? list.map((m) => (m.id === tempId ? ack.message : m))
                  : list;
                return { ...prev, [conversationId]: replaced };
              });
            }
            resolve(ack);
          }
        );
      });
    },
    [user]
  );

  const handleTyping = useCallback((conversationId, isTyping) => {
    socketRef.current?.emit('typing', { conversationId, isTyping });
  }, []);

  const handleDeleteMessage = useCallback(async (messageId, scope) => {
    await apiRequest(`/api/messages/${messageId}?scope=${scope}`, {
      method: 'DELETE',
    });
  }, []);

  if (loading) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-[#eae6df] dark:bg-[#0b141a]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-[#00a884] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-[#667781] dark:text-[#8696a0]">Loading PulseChat...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  return (
    <div className="h-full w-full flex bg-[#eae6df] dark:bg-[#0b141a] overflow-hidden">
      {/* Desktop: split-screen | Mobile: single-screen switch */}
      <div className="w-full h-full flex overflow-hidden">
        <div
          className={`${
            activeConversationId ? 'hidden md:flex' : 'flex'
          } w-full md:w-[360px] lg:w-[400px] h-full shrink-0`}
        >
          <Sidebar
            conversations={conversations}
            activeConversationId={activeConversationId}
            onSelectConversation={handleSelectConversation}
            onOpenNewChat={() => setShowNewChat(true)}
            onOpenNewGroup={() => setShowNewGroup(true)}
            onOpenProfile={() => setShowProfile(true)}
            typingMap={typingMap}
            socketConnected={socketConnected}
          />
        </div>

        <div
          className={`${
            activeConversationId ? 'flex' : 'hidden md:flex'
          } flex-1 h-full min-w-0`}
        >
          <ChatWindow
            conversation={activeConversation}
            messages={activeConversation ? messagesByConv[activeConversation.id] || [] : []}
            loadingMessages={loadingMessages}
            typingUsers={activeConversation ? typingMap[activeConversation.id] || [] : []}
            onBackMobile={handleBackMobile}
            onSendMessage={handleSendMessage}
            onTyping={handleTyping}
            onDeleteMessage={handleDeleteMessage}
            onOpenGroupInfo={(conv) => setGroupInfoConv(conv)}
            onPreviewImage={(msg) => setLightboxImage(msg)}
          />
        </div>
      </div>

      {showNewChat && (
        <NewChatModal
          onClose={() => setShowNewChat(false)}
          onSelectUser={handleStartDirectChat}
        />
      )}

      {showNewGroup && (
        <NewGroupModal
          onClose={() => setShowNewGroup(false)}
          onGroupCreated={handleGroupCreated}
        />
      )}

      {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}

      {groupInfoConv && (
        <GroupInfoModal
          conversation={groupInfoConv}
          onClose={() => setGroupInfoConv(null)}
          onUpdated={(updatedConv) => {
            setGroupInfoConv(updatedConv);
            setConversations((prev) =>
              prev.map((c) => (c.id === updatedConv.id ? updatedConv : c))
            );
          }}
        />
      )}

      {lightboxImage && (
        <ImageLightbox image={lightboxImage} onClose={() => setLightboxImage(null)} />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <MessengerShell />
      </AuthProvider>
    </ThemeProvider>
  );
}
