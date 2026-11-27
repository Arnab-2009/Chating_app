import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  ChevronDown,
  CornerUpLeft,
  Download,
  FileText,
  Info,
  MessageCircle,
  Paperclip,
  SendHorizontal,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest, resolveMediaUrl } from '../lib/api.js';
import {
  formatDateSeparator,
  formatFileSize,
  formatLastSeen,
  formatMessageTime,
} from '../lib/format.js';
import Avatar from './Avatar.jsx';
import EmojiPicker from './EmojiPicker.jsx';
import MessageTicks from './MessageTicks.jsx';

const SENDER_NAME_COLORS = [
  '#0284c7',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#059669',
  '#4f46e5',
  '#b45309',
];

function getSenderColor(userId = '') {
  let hash = 0;
  for (let i = 0; i < userId.length; i += 1) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return SENDER_NAME_COLORS[hash % SENDER_NAME_COLORS.length];
}

export default function ChatWindow({
  conversation,
  messages,
  loadingMessages,
  typingUsers,
  onBackMobile,
  onSendMessage,
  onTyping,
  onDeleteMessage,
  onOpenGroupInfo,
  onPreviewImage,
}) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [highlightedId, setHighlightedId] = useState(null);

  // Pending attachment preview before sending
  const [pendingAttachment, setPendingAttachment] = useState(null); // { file, previewUrl, isImage }
  const [attachmentCaption, setAttachmentCaption] = useState('');
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  const messagesEndRef = useRef(null);
  const messageRefs = useRef({});
  const fileInputRef = useRef(null);
  const emojiContainerRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const isTypingRef = useRef(false);

  // Auto-scroll to bottom when conversation changes or new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation?.id, messages.length]);

  // Reset composer state when switching conversations
  useEffect(() => {
    setReplyTo(null);
    setOpenMenuId(null);
    setShowEmoji(false);
    setPendingAttachment((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setAttachmentCaption('');

    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (isTypingRef.current && conversation?.id) {
        onTyping(conversation.id, false);
        isTypingRef.current = false;
      }
    };
  }, [conversation?.id]);

  // Close emoji & message menus on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (emojiContainerRef.current && !emojiContainerRef.current.contains(e.target)) {
        setShowEmoji(false);
      }
      if (!e.target.closest?.('[data-msg-menu]')) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const groupedMessages = useMemo(() => {
    const items = [];
    let lastDay = null;
    for (const msg of messages) {
      const d = new Date(msg.createdAt);
      const dayKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (dayKey !== lastDay) {
        items.push({ kind: 'date', id: `date-${dayKey}`, label: formatDateSeparator(msg.createdAt) });
        lastDay = dayKey;
      }
      items.push({ kind: 'msg', id: msg.id, message: msg });
    }
    return items;
  }, [messages]);

  if (!conversation) {
    return (
      <div className="hidden md:flex flex-1 flex-col items-center justify-center bg-[#f0f2f5] dark:bg-[#222e35] border-b-[6px] border-[#00a884] px-8 text-center">
        <div className="w-20 h-20 rounded-full bg-[#00a884]/15 flex items-center justify-center mb-5">
          <MessageCircle className="w-10 h-10 text-[#00a884]" />
        </div>
        <h2 className="text-2xl font-light text-[#41525d] dark:text-[#e9edef] mb-2">
          PulseChat for Web & Mobile
        </h2>
        <p className="text-sm text-[#667781] dark:text-[#8696a0] max-w-md leading-relaxed">
          Send and receive real-time messages, photos, and files across web browsers, Android, and iOS. Select a conversation or start a new chat from the sidebar.
        </p>
      </div>
    );
  }

  const handleInputChange = (val) => {
    setText(val);
    if (!conversation?.id) return;

    if (val.trim().length > 0) {
      if (!isTypingRef.current) {
        isTypingRef.current = true;
        onTyping(conversation.id, true);
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        if (isTypingRef.current) {
          isTypingRef.current = false;
          onTyping(conversation.id, false);
        }
      }, 2200);
    } else if (isTypingRef.current) {
      isTypingRef.current = false;
      onTyping(conversation.id, false);
    }
  };

  const handleSendText = async (e) => {
    e?.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTyping(conversation.id, false);
    }

    setText('');
    setShowEmoji(false);
    const currentReply = replyTo;
    setReplyTo(null);

    await onSendMessage({
      conversationId: conversation.id,
      content: trimmed,
      type: 'TEXT',
      replyToId: currentReply?.id || null,
      replyToSnapshot: currentReply || null,
    });
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendText();
    }
  };

  const handleFilePicked = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isImage = file.type.startsWith('image/');
    const previewUrl = isImage ? URL.createObjectURL(file) : null;
    setPendingAttachment({ file, previewUrl, isImage });
    setAttachmentCaption(text.trim());
  };

  const cancelAttachment = () => {
    if (pendingAttachment?.previewUrl) {
      URL.revokeObjectURL(pendingAttachment.previewUrl);
    }
    setPendingAttachment(null);
    setAttachmentCaption('');
  };

  const handleSendAttachment = async (e) => {
    e.preventDefault();
    if (!pendingAttachment?.file || uploadingAttachment) return;

    setUploadingAttachment(true);
    try {
      const formData = new FormData();
      formData.append('file', pendingAttachment.file);
      const uploaded = await apiRequest('/api/upload', {
        method: 'POST',
        body: formData,
      });

      const currentReply = replyTo;
      setReplyTo(null);
      setText('');

      await onSendMessage({
        conversationId: conversation.id,
        content: attachmentCaption.trim() || null,
        type: uploaded.type,
        fileUrl: uploaded.fileUrl,
        fileName: uploaded.fileName,
        fileSize: uploaded.fileSize,
        mimeType: uploaded.mimeType,
        replyToId: currentReply?.id || null,
        replyToSnapshot: currentReply || null,
      });

      cancelAttachment();
    } catch (err) {
      alert(err.message || 'Failed to upload attachment');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const scrollToMessage = (targetId) => {
    const el = messageRefs.current[targetId];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedId(targetId);
    setTimeout(() => setHighlightedId(null), 1600);
  };

  const headerSubtitle = () => {
    if (typingUsers.length > 0) {
      return conversation.isGroup
        ? `${typingUsers.map((t) => t.displayName.split(' ')[0]).join(', ')} typing...`
        : 'typing...';
    }
    if (conversation.isGroup) {
      const names = (conversation.participants || [])
        .map((p) => (p.userId === user?.id ? 'You' : p.user?.displayName?.split(' ')[0]))
        .filter(Boolean);
      return names.join(', ');
    }
    return conversation.otherUser?.isOnline
      ? 'online'
      : formatLastSeen(conversation.otherUser?.lastSeen);
  };

  return (
    <section className="relative flex-1 h-full flex flex-col bg-[#efeae2] dark:bg-[#0b141a] overflow-hidden">
      {/* Chat Header */}
      <header className="px-3 sm:px-4 py-2.5 bg-[#f0f2f5] dark:bg-[#202c33] border-b border-[#e9edef] dark:border-[#222d34] flex items-center justify-between gap-3 shrink-0 z-10 safe-top">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackMobile}
            className="md:hidden p-1.5 -ml-1 rounded-full text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="Back to chats"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => conversation.isGroup && onOpenGroupInfo(conversation)}
            className={`flex items-center gap-3 min-w-0 text-left ${
              conversation.isGroup ? 'cursor-pointer' : 'cursor-default'
            }`}
          >
            <Avatar
              name={conversation.name}
              avatarUrl={conversation.avatarUrl}
              avatarColor={conversation.avatarColor}
              isGroup={conversation.isGroup}
              isOnline={!conversation.isGroup && Boolean(conversation.otherUser?.isOnline)}
              showStatus={!conversation.isGroup}
            />
            <div className="min-w-0">
              <h2 className="font-semibold text-[15px] text-[#111b21] dark:text-[#e9edef] truncate">
                {conversation.name}
              </h2>
              <p
                className={`text-xs truncate ${
                  typingUsers.length > 0 || (!conversation.isGroup && conversation.otherUser?.isOnline)
                    ? 'text-[#00a884] font-medium'
                    : 'text-[#667781] dark:text-[#8696a0]'
                }`}
              >
                {headerSubtitle()}
              </p>
            </div>
          </button>
        </div>

        {conversation.isGroup && (
          <button
            type="button"
            onClick={() => onOpenGroupInfo(conversation)}
            className="p-2 rounded-full text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10"
            title="Group info & members"
          >
            <Info className="w-5 h-5" />
          </button>
        )}
      </header>

      {/* Messages Viewport */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-6 md:px-10 py-4 space-y-1.5 chat-wallpaper-light dark:chat-wallpaper-dark">
        {loadingMessages ? (
          <div className="flex justify-center py-8">
            <span className="px-4 py-1.5 rounded-full bg-white/90 dark:bg-[#202c33]/90 text-xs text-[#667781] dark:text-[#8696a0] shadow-sm">
              Loading messages...
            </span>
          </div>
        ) : groupedMessages.length === 0 ? (
          <div className="flex justify-center py-10">
            <span className="px-4 py-2 rounded-xl bg-white/90 dark:bg-[#182229] text-xs text-[#667781] dark:text-[#8696a0] shadow-sm text-center max-w-xs">
              Say hello to start your conversation with {conversation.name}!
            </span>
          </div>
        ) : (
          groupedMessages.map((item) => {
            if (item.kind === 'date') {
              return (
                <div key={item.id} className="flex justify-center py-2">
                  <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#182229] text-[11px] font-medium text-[#54656f] dark:text-[#8696a0] shadow-sm">
                    {item.label}
                  </span>
                </div>
              );
            }

            const msg = item.message;
            const isOwn = msg.senderId === user?.id;
            const isHighlighted = highlightedId === msg.id;

            return (
              <div
                key={msg.id}
                ref={(el) => {
                  if (el) messageRefs.current[msg.id] = el;
                }}
                className={`flex ${isOwn ? 'justify-end' : 'justify-start'} transition-colors duration-500 ${
                  isHighlighted ? 'bg-[#00a884]/20 rounded-xl py-1' : ''
                }`}
              >
                <div
                  className={`group relative max-w-[85%] sm:max-w-[72%] md:max-w-[65%] rounded-xl px-2.5 py-1.5 shadow-sm text-[14.2px] leading-snug ${
                    isOwn
                      ? 'bg-[#d9fdd3] dark:bg-[#005c4b] text-[#111b21] dark:text-[#e9edef] rounded-tr-none'
                      : 'bg-white dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] rounded-tl-none'
                  }`}
                >
                  {/* Group Sender Name */}
                  {conversation.isGroup && !isOwn && msg.sender && (
                    <p
                      className="text-xs font-semibold mb-0.5"
                      style={{ color: getSenderColor(msg.senderId) }}
                    >
                      {msg.sender.displayName}
                    </p>
                  )}

                  {/* Quoted Reply Snippet */}
                  {msg.replyTo && !msg.deletedForEveryone && (
                    <button
                      type="button"
                      onClick={() => scrollToMessage(msg.replyTo.id)}
                      className="w-full text-left mb-1.5 px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-black/25 border-l-4 border-[#00a884] block"
                    >
                      <p className="text-[11px] font-semibold text-[#00a884] truncate">
                        {msg.replyTo.senderId === user?.id ? 'You' : msg.replyTo.senderName}
                      </p>
                      <p className="text-xs text-[#667781] dark:text-[#aebac1] truncate">
                        {msg.replyTo.deletedForEveryone
                          ? 'This message was deleted'
                          : msg.replyTo.content ||
                            (msg.replyTo.type === 'IMAGE'
                              ? '📷 Photo'
                              : `📎 ${msg.replyTo.fileName || 'File'}`)}
                      </p>
                    </button>
                  )}

                  {/* Deleted State */}
                  {msg.deletedForEveryone ? (
                    <div className="flex items-center gap-1.5 italic text-[#667781] dark:text-[#8696a0] pr-12 py-0.5 text-[13.5px]">
                      <Ban className="w-3.5 h-3.5 shrink-0" />
                      <span>This message was deleted</span>
                    </div>
                  ) : (
                    <>
                      {/* Image Attachment */}
                      {msg.type === 'IMAGE' && msg.fileUrl && (
                        <button
                          type="button"
                          onClick={() => onPreviewImage(msg)}
                          className="block mb-1 rounded-lg overflow-hidden bg-black/5 max-w-xs"
                        >
                          <img
                            src={resolveMediaUrl(msg.fileUrl)}
                            alt={msg.fileName || 'Shared image'}
                            className="max-h-72 w-full object-cover hover:opacity-95 transition-opacity"
                            loading="lazy"
                          />
                        </button>
                      )}

                      {/* File Attachment */}
                      {msg.type === 'FILE' && msg.fileUrl && (
                        <a
                          href={resolveMediaUrl(msg.fileUrl)}
                          download={msg.fileName || 'attachment'}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-2.5 p-2.5 mb-1 rounded-lg bg-black/5 dark:bg-black/20 hover:bg-black/10 transition-colors min-w-[200px]"
                        >
                          <div className="w-9 h-9 rounded-lg bg-[#00a884]/15 text-[#00a884] flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium truncate">
                              {msg.fileName || 'Document'}
                            </p>
                            <p className="text-[11px] text-[#667781] dark:text-[#8696a0]">
                              {formatFileSize(msg.fileSize)}
                            </p>
                          </div>
                          <Download className="w-4 h-4 text-[#667781] dark:text-[#aebac1] shrink-0" />
                        </a>
                      )}

                      {/* Text Content */}
                      {msg.content && (
                        <p className="whitespace-pre-wrap break-words pr-1">
                          {msg.content}
                        </p>
                      )}
                    </>
                  )}

                  {/* Timestamp & Ticks */}
                  <div className="flex items-center justify-end gap-1 mt-0.5 -mb-0.5 select-none">
                    <span className="text-[10.5px] text-[#667781] dark:text-[#8696a0]">
                      {formatMessageTime(msg.createdAt)}
                    </span>
                    {isOwn && !msg.deletedForEveryone && <MessageTicks status={msg.status} />}
                  </div>

                  {/* Message Actions Trigger */}
                  <div data-msg-menu className="absolute top-1 right-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenuId((prev) => (prev === msg.id ? null : msg.id));
                      }}
                      className={`p-0.5 rounded-md bg-inherit opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity text-[#667781] dark:text-[#aebac1] ${
                        openMenuId === msg.id ? '!opacity-100' : ''
                      }`}
                      title="Message options"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>

                    {openMenuId === msg.id && (
                      <div
                        className={`absolute top-6 ${
                          isOwn ? 'right-0' : 'left-0'
                        } z-30 w-44 py-1 rounded-xl bg-white dark:bg-[#233138] border border-[#e9edef] dark:border-[#2a3942] shadow-xl text-sm`}
                      >
                        {!msg.deletedForEveryone && (
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTo(msg);
                              setOpenMenuId(null);
                            }}
                            className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] text-left"
                          >
                            <CornerUpLeft className="w-4 h-4 text-[#00a884]" />
                            <span>Reply</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteMessage(msg.id, 'me');
                            setOpenMenuId(null);
                          }}
                          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] text-left"
                        >
                          <Trash2 className="w-4 h-4 text-[#667781]" />
                          <span>Delete for me</span>
                        </button>
                        {isOwn && !msg.deletedForEveryone && (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteMessage(msg.id, 'everyone');
                              setOpenMenuId(null);
                            }}
                            className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-red-50 dark:hover:bg-red-900/20 text-red-600 dark:text-red-400 text-left"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Delete for everyone</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Attachment Preview Overlay before Sending */}
      {pendingAttachment && (
        <div className="absolute inset-0 z-30 bg-[#efeae2]/95 dark:bg-[#0b141a]/95 backdrop-blur-sm flex flex-col">
          <div className="px-4 py-3 bg-[#f0f2f5] dark:bg-[#202c33] flex items-center justify-between border-b border-[#e9edef] dark:border-[#222d34]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={cancelAttachment}
                className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
              <span className="font-semibold text-sm truncate max-w-[220px] sm:max-w-md">
                {pendingAttachment.file.name}
              </span>
            </div>
            <span className="text-xs text-[#667781] dark:text-[#8696a0]">
              {formatFileSize(pendingAttachment.file.size)}
            </span>
          </div>

          <div className="flex-1 flex items-center justify-center p-6 overflow-hidden">
            {pendingAttachment.isImage ? (
              <img
                src={pendingAttachment.previewUrl}
                alt="Attachment preview"
                className="max-h-full max-w-full rounded-xl object-contain shadow-lg"
              />
            ) : (
              <div className="p-8 rounded-2xl bg-white dark:bg-[#202c33] shadow-lg flex flex-col items-center gap-3 max-w-sm text-center">
                <div className="w-16 h-16 rounded-2xl bg-[#00a884]/15 text-[#00a884] flex items-center justify-center">
                  <FileText className="w-8 h-8" />
                </div>
                <p className="font-semibold text-sm break-all">{pendingAttachment.file.name}</p>
                <p className="text-xs text-[#667781] dark:text-[#8696a0]">
                  {formatFileSize(pendingAttachment.file.size)}
                </p>
              </div>
            )}
          </div>

          <form
            onSubmit={handleSendAttachment}
            className="px-4 py-3 bg-[#f0f2f5] dark:bg-[#202c33] border-t border-[#e9edef] dark:border-[#222d34] flex items-center gap-3 safe-bottom"
          >
            <input
              type="text"
              value={attachmentCaption}
              onChange={(e) => setAttachmentCaption(e.target.value)}
              placeholder="Add a caption..."
              className="flex-1 px-4 py-2.5 rounded-xl bg-white dark:bg-[#2a3942] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none focus:ring-2 focus:ring-[#00a884]"
            />
            <button
              type="submit"
              disabled={uploadingAttachment}
              className="w-11 h-11 rounded-full bg-[#00a884] hover:bg-[#008f70] disabled:opacity-60 text-white flex items-center justify-center shadow-md shrink-0"
              title="Send attachment"
            >
              <SendHorizontal className="w-5 h-5" />
            </button>
          </form>
        </div>
      )}

      {/* Reply Quote Bar */}
      {replyTo && (
        <div className="px-4 py-2 bg-[#f0f2f5] dark:bg-[#202c33] border-t border-[#e9edef] dark:border-[#222d34] flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1 pl-3 border-l-4 border-[#00a884] bg-white/70 dark:bg-[#111b21]/70 rounded-r-lg py-1.5 pr-2">
            <p className="text-xs font-semibold text-[#00a884] truncate">
              Replying to {replyTo.senderId === user?.id ? 'yourself' : replyTo.sender?.displayName || 'User'}
            </p>
            <p className="text-xs text-[#667781] dark:text-[#8696a0] truncate">
              {replyTo.content || (replyTo.type === 'IMAGE' ? '📷 Photo' : `📎 ${replyTo.fileName || 'File'}`)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            className="p-1.5 rounded-full text-[#667781] hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Composer Footer */}
      <footer className="relative px-3 py-2.5 bg-[#f0f2f5] dark:bg-[#202c33] border-t border-[#e9edef] dark:border-[#222d34] flex items-end gap-2 shrink-0 safe-bottom">
        {/* Emoji Picker Popover */}
        <div ref={emojiContainerRef} className="relative">
          {showEmoji && (
            <div className="absolute bottom-12 left-0 z-30">
              <EmojiPicker onSelect={(emoji) => handleInputChange(`${text}${emoji}`)} />
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowEmoji((prev) => !prev)}
            className="p-2.5 rounded-full text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            title="Emoji"
          >
            <Smile className="w-5 h-5" />
          </button>
        </div>

        {/* File / Image Picker */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="p-2.5 rounded-full text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          title="Attach image or file"
        >
          <Paperclip className="w-5 h-5" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={handleFilePicked}
        />

        {/* Message Text Input */}
        <textarea
          rows={1}
          value={text}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a message"
          className="flex-1 max-h-32 min-h-[42px] px-4 py-2.5 rounded-2xl bg-white dark:bg-[#2a3942] text-sm text-[#111b21] dark:text-[#e9edef] placeholder-[#667781] dark:placeholder-[#8696a0] resize-none focus:outline-none focus:ring-2 focus:ring-[#00a884]/50"
        />

        {/* Send Button */}
        <button
          type="button"
          onClick={handleSendText}
          disabled={!text.trim()}
          className="w-10 h-10 rounded-full bg-[#00a884] hover:bg-[#008f70] disabled:opacity-45 disabled:hover:bg-[#00a884] text-white flex items-center justify-center transition-colors shrink-0 shadow-sm"
          title="Send message"
        >
          <SendHorizontal className="w-5 h-5" />
        </button>
      </footer>
    </section>
  );
}
