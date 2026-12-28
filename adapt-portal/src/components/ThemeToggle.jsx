import React from 'react';
import { Moon, Sun } from 'lucide-react';

/**
 * Tactile Light / Dark mode pill switch aligned with the ADAPT palette.
 */
export default function ThemeToggle({
  theme = 'light',
  onToggle,
  onDarkSurface = false,
  compact = false,
}) {
  const isDark = theme === 'dark';

  const handleClick = (e) => {
    e.stopPropagation();
    if (onToggle) onToggle();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      aria-pressed={isDark}
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      className={`group inline-flex items-center gap-1.5 rounded-full border p-1 transition-all cursor-pointer select-none ${
        onDarkSurface
          ? 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
          : isDark
          ? 'bg-[#1B212C] hover:bg-[#232A38] border-white/12 text-gray-100'
          : 'bg-[#F5F6F8] hover:bg-gray-200/70 border-gray-200/80 text-[#0F1115]'
      }`}
    >
      <span
        className={`flex h-6 w-6 items-center justify-center rounded-full transition-all ${
          !isDark
            ? onDarkSurface
              ? 'bg-[#00D084] text-[#0F1115] shadow-xs'
              : 'bg-white text-amber-500 shadow-xs'
            : 'text-gray-400 group-hover:text-gray-200'
        }`}
      >
        <Sun className="h-3.5 w-3.5" />
      </span>
      <span
        className={`flex h-6 w-6 items-center justify-center rounded-full transition-all ${
          isDark
            ? 'bg-[#6366F1] text-white shadow-xs'
            : onDarkSurface
            ? 'text-gray-300 group-hover:text-white'
            : 'text-gray-400 group-hover:text-[#0F1115]'
        }`}
      >
        <Moon className="h-3.5 w-3.5" />
      </span>
      {!compact && (
        <span className="hidden md:inline pr-2 text-[11px] font-bold tracking-tight">
          {isDark ? 'Dark' : 'Light'}
        </span>
      )}
    </button>
  );
}
