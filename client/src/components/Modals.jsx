import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Download, Search, UserPlus, Users, X } from 'lucide-react';
import { apiRequest, resolveMediaUrl } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Avatar from './Avatar.jsx';

const COLOR_CHOICES = [
  '#00a884',
  '#0284c7',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#0d9488',
  '#4f46e5',
  '#b45309',
];

export function NewChatModal({ onClose, onSelectUser }) {
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await apiRequest(`/api/users?search=${encodeURIComponent(search)}`);
        if (!cancelled) setUsers(data.users || []);
      } catch {
        if (!cancelled) setUsers([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search]);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#111b21] rounded-2xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 bg-[#008069] dark:bg-[#202c33] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <UserPlus className="w-5 h-5" />
            <h3 className="font-semibold text-base">New Chat</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-full hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 border-b border-[#e9edef] dark:border-[#222d34]">
          <div className="relative">
            <Search className="w-4 h-4 text-[#667781] dark:text-[#8696a0] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, @username, email, or phone..."
              className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] placeholder-[#667781] dark:placeholder-[#8696a0] focus:outline-none focus:ring-2 focus:ring-[#00a884]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#e9edef]/60 dark:divide-[#222d34]">
          {loading ? (
            <div className="p-8 text-center text-sm text-[#667781] dark:text-[#8696a0]">
              Searching directory...
            </div>
          ) : users.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#667781] dark:text-[#8696a0]">
              No users found. Invite a friend to register an account!
            </div>
          ) : (
            users.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => onSelectUser(u)}
                className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-[#f5f6f6] dark:hover:bg-[#202c33] transition-colors text-left"
              >
                <Avatar
                  name={u.displayName}
                  avatarUrl={u.avatarUrl}
                  avatarColor={u.avatarColor}
                  isOnline={u.isOnline}
                  showStatus
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-sm text-[#111b21] dark:text-[#e9edef] truncate">
                      {u.displayName}
                    </p>
                    <span className="text-[11px] text-[#667781] dark:text-[#8696a0] shrink-0">
                      @{u.username}
                    </span>
                  </div>
                  <p className="text-xs text-[#667781] dark:text-[#8696a0] truncate mt-0.5">
                    {u.about}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function NewGroupModal({ onClose, onGroupCreated }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    apiRequest(`/api/users?search=${encodeURIComponent(search)}`)
      .then((data) => {
        if (!cancelled) setUsers(data.users || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [search]);

  const toggleUser = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Group name is required.');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Select at least one participant.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const data = await apiRequest('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({
          isGroup: true,
          name: name.trim(),
          description: description.trim() || undefined,
          participantIds: selectedIds,
        }),
      });
      onGroupCreated(data.conversation);
    } catch (err) {
      setError(err.message || 'Failed to create group');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <form
        onSubmit={handleCreate}
        className="w-full max-w-md bg-white dark:bg-[#111b21] rounded-2xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="px-5 py-4 bg-[#008069] dark:bg-[#202c33] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5" />
            <h3 className="font-semibold text-base">New Group Chat</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-full hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 border-b border-[#e9edef] dark:border-[#222d34]">
          {error && (
            <div className="text-xs px-3 py-2 rounded-lg bg-red-50 dark:bg-red-900/25 text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Group subject (e.g. Weekend Trip)"
            className="w-full px-3.5 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none focus:ring-2 focus:ring-[#00a884]"
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional description"
            className="w-full px-3.5 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none focus:ring-2 focus:ring-[#00a884]"
          />
          <div className="relative">
            <Search className="w-4 h-4 text-[#667781] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter members..."
              className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none focus:ring-2 focus:ring-[#00a884]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#e9edef]/60 dark:divide-[#222d34]">
          {users.map((u) => {
            const selected = selectedIds.includes(u.id);
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => toggleUser(u.id)}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#202c33] text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={u.displayName} avatarUrl={u.avatarUrl} avatarColor={u.avatarColor} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#111b21] dark:text-[#e9edef] truncate">
                      {u.displayName}
                    </p>
                    <p className="text-xs text-[#667781] dark:text-[#8696a0] truncate">@{u.username}</p>
                  </div>
                </div>
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center border transition-colors ${
                    selected
                      ? 'bg-[#00a884] border-[#00a884] text-white'
                      : 'border-[#8696a0]'
                  }`}
                >
                  {selected && <Check className="w-3.5 h-3.5" />}
                </div>
              </button>
            );
          })}
        </div>

        <div className="p-4 border-t border-[#e9edef] dark:border-[#222d34] flex items-center justify-between">
          <span className="text-xs text-[#667781] dark:text-[#8696a0]">
            {selectedIds.length} member{selectedIds.length === 1 ? '' : 's'} selected
          </span>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#008f70] disabled:opacity-60 text-white text-sm font-semibold"
          >
            {submitting ? 'Creating...' : 'Create Group'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ProfileModal({ onClose }) {
  const { user, updateProfile } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [about, setAbout] = useState(user?.about || '');
  const [avatarColor, setAvatarColor] = useState(user?.avatarColor || '#00a884');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const fileRef = useRef(null);

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const uploaded = await apiRequest('/api/upload', {
        method: 'POST',
        body: formData,
      });
      setAvatarUrl(uploaded.fileUrl);
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({
        displayName,
        about,
        avatarColor,
        avatarUrl,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-md bg-white dark:bg-[#111b21] rounded-2xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden"
      >
        <div className="px-5 py-4 bg-[#008069] dark:bg-[#202c33] text-white flex items-center justify-between">
          <h3 className="font-semibold text-base">Your Profile</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-full hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-col items-center gap-3">
            <div className="relative">
              <Avatar
                name={displayName || user?.username}
                avatarUrl={avatarUrl}
                avatarColor={avatarColor}
                size="xl"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[#00a884] text-white flex items-center justify-center shadow-md hover:bg-[#008f70]"
                title="Change avatar photo"
              >
                <Camera className="w-4 h-4" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarUpload}
              />
            </div>

            <div className="flex items-center gap-2">
              {COLOR_CHOICES.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => {
                    setAvatarColor(color);
                    setAvatarUrl(null);
                  }}
                  className={`w-5 h-5 rounded-full transition-transform ${
                    avatarColor === color && !avatarUrl ? 'scale-125 ring-2 ring-offset-2 ring-[#00a884]' : ''
                  }`}
                  style={{ backgroundColor: color }}
                  title="Use initials avatar with this color"
                />
              ))}
            </div>
            <p className="text-xs text-[#667781] dark:text-[#8696a0]">
              @{user?.username} {user?.phone ? `• ${user.phone}` : ''} {user?.email ? `• ${user.email}` : ''}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#00a884] mb-1">
              Display Name
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none focus:ring-2 focus:ring-[#00a884]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#00a884] mb-1">
              About Status
            </label>
            <input
              type="text"
              maxLength={140}
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] text-sm text-[#111b21] dark:text-[#e9edef] focus:outline-none focus:ring-2 focus:ring-[#00a884]"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            {savedNotice && (
              <span className="text-xs font-medium text-[#00a884]">Profile saved!</span>
            )}
            <button
              type="submit"
              disabled={saving || uploading}
              className="px-5 py-2 rounded-xl bg-[#00a884] hover:bg-[#008f70] disabled:opacity-60 text-white text-sm font-semibold"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export function GroupInfoModal({ conversation, onClose, onUpdated }) {
  const [directory, setDirectory] = useState([]);
  const [adding, setAdding] = useState(false);

  const memberIds = new Set((conversation.participants || []).map((p) => p.userId));

  useEffect(() => {
    apiRequest('/api/users')
      .then((data) => {
        setDirectory((data.users || []).filter((u) => !memberIds.has(u.id)));
      })
      .catch(() => {});
  }, [conversation.id]);

  const handleAddMember = async (userId) => {
    setAdding(true);
    try {
      const data = await apiRequest(`/api/conversations/${conversation.id}/participants`, {
        method: 'POST',
        body: JSON.stringify({ userIds: [userId] }),
      });
      onUpdated(data.conversation);
      setDirectory((prev) => prev.filter((u) => u.id !== userId));
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#111b21] rounded-2xl shadow-2xl border border-[#e9edef] dark:border-[#222d34] overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 bg-[#008069] dark:bg-[#202c33] text-white flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-base">{conversation.name}</h3>
            <p className="text-xs text-white/80">{conversation.participants?.length || 0} members</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-full hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {conversation.description && (
            <p className="text-xs text-[#667781] dark:text-[#8696a0] bg-[#f0f2f5] dark:bg-[#202c33] p-3 rounded-xl">
              {conversation.description}
            </p>
          )}

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#00a884] mb-2">
              Participants
            </p>
            <div className="space-y-2">
              {(conversation.participants || []).map((p) => (
                <div key={p.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={p.user?.displayName}
                      avatarUrl={p.user?.avatarUrl}
                      avatarColor={p.user?.avatarColor}
                      isOnline={p.user?.isOnline}
                      showStatus
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{p.user?.displayName}</p>
                      <p className="text-xs text-[#667781] dark:text-[#8696a0] truncate">
                        {p.user?.about}
                      </p>
                    </div>
                  </div>
                  {p.role === 'ADMIN' && (
                    <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-[#00a884]/15 text-[#00a884]">
                      Admin
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {directory.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#667781] dark:text-[#8696a0] mb-2">
                Add Members
              </p>
              <div className="space-y-2">
                {directory.map((u) => (
                  <div key={u.id} className="flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={u.displayName} avatarUrl={u.avatarUrl} avatarColor={u.avatarColor} size="sm" />
                      <span className="text-sm truncate">{u.displayName}</span>
                    </div>
                    <button
                      type="button"
                      disabled={adding}
                      onClick={() => handleAddMember(u.id)}
                      className="text-xs px-3 py-1 rounded-lg bg-[#00a884]/15 text-[#00a884] hover:bg-[#00a884] hover:text-white font-semibold transition-colors"
                    >
                      Add
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ImageLightbox({ image, onClose }) {
  if (!image) return null;
  const src = resolveMediaUrl(image.fileUrl);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl flex items-center justify-between text-white pb-3"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-sm truncate">{image.fileName || 'Image Preview'}</span>
        <div className="flex items-center gap-2">
          <a
            href={src}
            download={image.fileName || 'image'}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20"
            title="Download image"
          >
            <Download className="w-5 h-5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>
      <img
        src={src}
        alt={image.fileName || 'Attachment'}
        className="max-h-[82vh] max-w-full rounded-lg object-contain shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}
