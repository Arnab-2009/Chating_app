import React from 'react';
import { Users } from 'lucide-react';
import { resolveMediaUrl } from '../lib/api.js';
import { getInitials } from '../lib/format.js';

const SIZES = {
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-20 h-20 text-2xl',
};

export default function Avatar({
  name,
  avatarUrl,
  avatarColor = '#00a884',
  isOnline = false,
  isGroup = false,
  size = 'md',
  showStatus = false,
}) {
  const resolved = resolveMediaUrl(avatarUrl);
  const sizeClass = SIZES[size] || SIZES.md;

  return (
    <div className="relative inline-flex shrink-0">
      {resolved ? (
        <img
          src={resolved}
          alt={name || 'Avatar'}
          className={`${sizeClass} rounded-full object-cover bg-slate-200 dark:bg-slate-700`}
        />
      ) : (
        <div
          className={`${sizeClass} rounded-full flex items-center justify-center font-semibold text-white select-none shadow-sm`}
          style={{ backgroundColor: avatarColor || '#00a884' }}
        >
          {isGroup ? <Users className="w-1/2 h-1/2" /> : getInitials(name)}
        </div>
      )}

      {showStatus && isOnline && (
        <span
          title="Online"
          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#25d366] ring-2 ring-white dark:ring-[#111b21]"
        />
      )}
    </div>
  );
}
