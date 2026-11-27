import React, { useMemo, useState } from 'react';
import {
  FileText,
  Image as ImageIcon,
  LogOut,
  MessageSquarePlus,
  Moon,
  Search,
  Sun,
  Users,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { formatChatListTime } from '../lib/format.js';
import Avatar from './Avatar.jsx';
import MessageTicks from './MessageTicks.jsx';

export default function Sidebar({
  conversations,
  activeConversationId,
  onSelectConversation,
  onOpenNewChat,
  onOpenNewGroup,
  onOpenProfile,
  typingMap,
  socketConnected,
}) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [search, setSearch] = useState('');

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => {
      const nameMatch = (c.name || '').toLowerCase().includes(q);
      const lastMsgMatch = (c.lastMessage?.content || '').toLowerCase().includes(q);
      const usernameMatch = (c.otherUser?.username || '').toLowerCase().includes(q);
      return nameMatch || lastMsgMatch || usernameMatch;
    });
  }, [conversations, search]);

  return (
    <aside className="h-full w-full flex flex-col bg-white dark:bg-[#111b21] border-r border-[#e9edef] dark:border-[#222d34]">
      {/* Top Header */}
      <header className="px-4 py-3 bg-[#f0f2f5] dark:bg-[#202c33] flex items-center justify-between gap-2 shrink-0 safe-top">
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex items-center gap-2.5 min-w-0 text-left group"
          title="Edit profile"
        >
          <Avatar
            name={user?.displayName || user?.username}
            avatarUrl={user?.avatarUrl}
            avatarColor={user?.avatarColor}
            isOnline={socketConnected}
            showStatus
          />
          <div className="min-w-0">
            <p className="font-semibold text-sm text-[#111b21] dark:text-[#e9edef] truncate group-hover:text-[#00a884] transition-colors">
              {user?.displayName || user?.username}
            </p>
            <p className="text-[11px] text-[#667781] dark:text-[#8696a0] truncate">
              {user?.about}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenNewGroup}
            className="p-2 rounded-full text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            title="New Group"
          >
            <Users className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onOpenNewChat}
            className="p-2 rounded-full text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            title="New Chat"
          >
            <MessageSquarePlus className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-full text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={logout}
            className="p-2 rounded-full text-[#54656f] dark:text-[#aebac1] hover:bg-red-500/10 hover:text-red-500 transition-colors"
            title="Sign Out"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Reconnecting Banner */}
      {!socketConnected && (
        <div className="px-4 py-1.5 bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2 border-b border-amber-500/20">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Reconnecting to messaging server...</span>
        </div>
      )}

      {/* Search Bar */}
      <div className="px-3 py-2 border-b border-[#e9edef] dark:border-[#222d34] shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-[#667781] dark:text-[#8696a0] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search or start new chat"
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] placeholder-[#667781] dark:placeholder-[#8696a0] focus:outline-none focus:ring-2 focus:ring-[#00a884]/60"
          />
        </div>
      </div>

      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#e9edef]/60 dark:divide-[#222d34]/70">
        {filteredConversations.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <p className="text-sm text-[#667781] dark:text-[#8696a0]">
              {search ? 'No matching chats found.' : 'No conversations yet.'}
            </p>
            {!search && (
              <button
                type="button"
                onClick={onOpenNewChat}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#008f70] text-white text-sm font-semibold transition-colors"
              >
                <MessageSquarePlus className="w-4 h-4" />
                Start a Chat
              </button>
            )}
          </div>
        ) : (
          filteredConversations.map((conv) => {
            const isActive = conv.id === activeConversationId;
            const typingUsers = typingMap[conv.id] || [];
            const isTyping = typingUsers.length > 0;
            const lastMsg = conv.lastMessage;
            const isOwnLast = lastMsg && lastMsg.senderId === user?.id;

            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => onSelectConversation(conv)}
                className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors ${
                  isActive
                    ? 'bg-[#f0f2f5] dark:bg-[#2a3942]'
                    : 'hover:bg-[#f5f6f6] dark:hover:bg-[#202c33]'
                }`}
              >
                <Avatar
                  name={conv.name}
                  avatarUrl={conv.avatarUrl}
                  avatarColor={conv.avatarColor}
                  isGroup={conv.isGroup}
                  isOnline={!conv.isGroup && Boolean(conv.otherUser?.isOnline)}
                  showStatus={!conv.isGroup}
                  size="lg"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-[15px] text-[#111b21] dark:text-[#e9edef] truncate">
                      {conv.name}
                    </p>
                    <span
                      className={`text-[11px] shrink-0 ${
                        conv.unreadCount > 0
                          ? 'text-[#00a884] font-semibold'
                          : 'text-[#667781] dark:text-[#8696a0]'
                      }`}
                    >
                      {formatChatListTime(lastMsg?.createdAt || conv.updatedAt)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <div className="flex items-center gap-1 min-w-0 text-[13px] text-[#667781] dark:text-[#8696a0]">
                      {isTyping ? (
                        <span className="text-[#00a884] font-medium truncate">
                          {conv.isGroup
                            ? `${typingUsers[0].displayName} is typing...`
                            : 'typing...'}
                        </span>
                      ) : !lastMsg ? (
                        <span className="italic truncate">Tap to start chatting</span>
                      ) : lastMsg.deletedForEveryone ? (
                        <span className="italic truncate">This message was deleted</span>
                      ) : (
                        <>
                          {isOwnLast && (
                            <span className="shrink-0">
                              <MessageTicks status={lastMsg.status} />
                            </span>
                          )}
                          {conv.isGroup && lastMsg.sender && !isOwnLast && (
                            <span className="font-medium shrink-0">
                              {lastMsg.sender.displayName.split(' ')[0]}:
                            </span>
                          )}
                          {lastMsg.type === 'IMAGE' && (
                            <ImageIcon className="w-3.5 h-3.5 shrink-0 inline" />
                          )}
                          {lastMsg.type === 'FILE' && (
                            <FileText className="w-3.5 h-3.5 shrink-0 inline" />
                          )}
                          <span className="truncate">
                            {lastMsg.content ||
                              (lastMsg.type === 'IMAGE'
                                ? 'Photo'
                                : lastMsg.fileName || 'Attachment')}
                          </span>
                        </>
                      )}
                    </div>

                    {conv.unreadCount > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#25d366] text-[#111b21] text-[11px] font-bold flex items-center justify-center shrink-0">
                        {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
