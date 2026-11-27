import React, { useState } from 'react';

const EMOJI_CATEGORIES = [
  {
    label: 'Smileys',
    icon: '😀',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '😉', '😊', '😇',
      '🥰', '😍', '🤩', '😘', '😋', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🥳',
      '😏', '😒', '😔', '😢', '😭', '😤', '😠', '🤯', '😳', '🥺', '🤔', '🤗',
      '🤫', '🤭', '😴', '🤒',
    ],
  },
  {
    label: 'Gestures',
    icon: '👍',
    emojis: [
      '👍', '👎', '👌', '🤌', '✌️', '🤞', '🤟', '🤘', '🤙', '👋', '🤚', '👏',
      '🙌', '🤝', '🙏', '💪', '🫶', '🫡', '✍️', '👀',
    ],
  },
  {
    label: 'Hearts',
    icon: '❤️',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💔', '❤️‍🔥', '💕', '💖',
      '✨', '🔥', '💯', '🎉', '🎊', '🏆', '⭐', '⚡',
    ],
  },
  {
    label: 'Work & Fun',
    icon: '💻',
    emojis: [
      '💻', '📱', '📷', '🎥', '🎧', '🎵', '📌', '📍', '📅', '📝', '✅', '❌',
      '⚠️', '🚀', '☕', '🍕', '🍔', '🌍', '🏠', '🚗',
    ],
  },
];

export default function EmojiPicker({ onSelect }) {
  const [activeTab, setActiveTab] = useState(0);

  return (
    <div className="w-72 sm:w-80 bg-white dark:bg-[#233138] border border-[#e9edef] dark:border-[#2a3942] rounded-2xl shadow-xl overflow-hidden">
      <div className="flex border-b border-[#e9edef] dark:border-[#2a3942] bg-[#f0f2f5] dark:bg-[#202c33]">
        {EMOJI_CATEGORIES.map((cat, idx) => (
          <button
            key={cat.label}
            type="button"
            onClick={() => setActiveTab(idx)}
            className={`flex-1 py-2 text-base transition-colors ${
              activeTab === idx
                ? 'bg-white dark:bg-[#233138] border-b-2 border-[#00a884]'
                : 'opacity-70 hover:opacity-100'
            }`}
            title={cat.label}
          >
            {cat.icon}
          </button>
        ))}
      </div>
      <div className="p-2.5 h-52 overflow-y-auto">
        <p className="text-[11px] font-medium uppercase tracking-wider text-[#667781] dark:text-[#8696a0] mb-1.5 px-1">
          {EMOJI_CATEGORIES[activeTab].label}
        </p>
        <div className="grid grid-cols-8 gap-1">
          {EMOJI_CATEGORIES[activeTab].emojis.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onSelect(emoji)}
              className="h-8 w-8 flex items-center justify-center rounded-lg text-xl hover:bg-[#f0f2f5] dark:hover:bg-[#2a3942] transition-transform active:scale-90"
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
