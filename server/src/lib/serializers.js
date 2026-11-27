const AVATAR_PALETTE = [
  '#00a884',
  '#0284c7',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#0d9488',
  '#4f46e5',
  '#b45309',
];

export function pickAvatarColor(seed = '') {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    phone: user.phone,
    displayName: user.displayName,
    about: user.about,
    avatarUrl: user.avatarUrl,
    avatarColor: user.avatarColor,
    isOnline: Boolean(user.isOnline),
    lastSeen: user.lastSeen,
    createdAt: user.createdAt,
  };
}

export function formatMessage(message) {
  if (!message) return null;
  const isDeleted = Boolean(message.deletedForEveryone);
  return {
    id: message.id,
    conversationId: message.conversationId,
    senderId: message.senderId,
    sender: message.sender ? sanitizeUser(message.sender) : undefined,
    content: isDeleted ? null : message.content,
    type: isDeleted ? 'TEXT' : message.type,
    fileUrl: isDeleted ? null : message.fileUrl,
    fileName: isDeleted ? null : message.fileName,
    fileSize: isDeleted ? null : message.fileSize,
    mimeType: isDeleted ? null : message.mimeType,
    replyToId: message.replyToId,
    replyTo: message.replyTo
      ? {
          id: message.replyTo.id,
          senderId: message.replyTo.senderId,
          senderName: message.replyTo.sender?.displayName || message.replyTo.sender?.username || 'User',
          content: message.replyTo.deletedForEveryone ? null : message.replyTo.content,
          type: message.replyTo.deletedForEveryone ? 'TEXT' : message.replyTo.type,
          fileName: message.replyTo.deletedForEveryone ? null : message.replyTo.fileName,
          deletedForEveryone: Boolean(message.replyTo.deletedForEveryone),
        }
      : null,
    status: message.status,
    deletedForEveryone: isDeleted,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
  };
}

export function formatConversation(conversation, currentUserId, unreadCount = 0, lastMessage = null) {
  const participants = (conversation.participants || []).map((p) => ({
    id: p.id,
    userId: p.userId,
    role: p.role,
    joinedAt: p.joinedAt,
    lastReadAt: p.lastReadAt,
    user: sanitizeUser(p.user),
  }));

  const otherParticipant = !conversation.isGroup
    ? participants.find((p) => p.userId !== currentUserId)?.user || participants[0]?.user || null
    : null;

  return {
    id: conversation.id,
    isGroup: Boolean(conversation.isGroup),
    name: conversation.isGroup ? conversation.name : otherParticipant?.displayName || 'Direct Chat',
    description: conversation.description,
    avatarUrl: conversation.isGroup ? conversation.avatarUrl : otherParticipant?.avatarUrl || null,
    avatarColor: conversation.isGroup ? '#00a884' : otherParticipant?.avatarColor || '#00a884',
    createdById: conversation.createdById,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    participants,
    otherUser: otherParticipant,
    unreadCount,
    lastMessage: lastMessage ? formatMessage(lastMessage) : null,
  };
}
