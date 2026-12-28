import React, { useState } from 'react';
import {
  Check,
  LogOut,
  Share2,
  ShieldCheck,
  GraduationCap,
  Layers,
  ReceiptIndianRupee,
  Award,
  FileSpreadsheet,
  FileText,
  FolderKanban,
} from 'lucide-react';
import { DOCUMENT_CATEGORIES } from '../data/mockRecords';
import ThemeToggle from './ThemeToggle';

const CATEGORY_ICONS = {
  All: Layers,
  'Fee Bills': ReceiptIndianRupee,
  Certificates: Award,
  Marksheets: FileSpreadsheet,
  'My Documents': FileText,
  Other: FolderKanban,
};

export default function Navbar({
  user,
  activeCategory,
  onCategoryChange,
  onLogout,
  pendingCount = 0,
  shareUrl = '',
  onCopyShareLink,
  theme = 'light',
  onToggleTheme,
}) {
  const isTeacher = user.role === 'teacher';
  const [copied, setCopied] = useState(false);

  const handleShare = () => {
    if (onCopyShareLink) {
      onCopyShareLink();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full backdrop-blur-xl bg-white/85 border-b border-gray-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 sm:h-18 flex items-center justify-between gap-4">
          {/* Brand Wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="font-display text-2xl font-extrabold tracking-tight text-[#0F1115]">
                ADAPT<span className="text-[#00D084]">.</span>
              </span>
            </div>
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                isTeacher
                  ? 'bg-[#6366F1]/10 text-[#6366F1] border border-[#6366F1]/25'
                  : 'bg-[#00D084]/12 text-[#059669] border border-[#00D084]/30'
              }`}
            >
              {isTeacher ? (
                <>
                  <ShieldCheck className="w-3 h-3" />
                  Faculty Desk
                </>
              ) : (
                <>
                  <GraduationCap className="w-3 h-3" />
                  Student Vault
                </>
              )}
            </span>
          </div>

          {/* Centered Category Filter Pills (Student Portal on wide laptop/desktop) */}
          {!isTeacher ? (
            <nav
              aria-label="Document categories"
              className="hidden xl:flex items-center gap-1 p-1 rounded-full bg-[#F5F6F8] border border-gray-200/80"
            >
              {DOCUMENT_CATEGORIES.map((category) => {
                const Icon = CATEGORY_ICONS[category] || Layers;
                const isActive = activeCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => onCategoryChange(category)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-[#0F1115] text-white shadow-sm'
                        : 'text-gray-600 hover:text-[#0F1115] hover:bg-white/70'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {category}
                  </button>
                );
              })}
            </nav>
          ) : (
            <div className="hidden md:flex items-center gap-2 rounded-full bg-[#F5F6F8] border border-gray-200/80 px-4 py-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              <span className="text-xs font-semibold text-[#0F1115]">
                {pendingCount} {pendingCount === 1 ? 'Document' : 'Documents'} Awaiting Verification
              </span>
            </div>
          )}

          {/* Right Share, Theme Switch, User Badge & Log Out */}
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} compact />

            {shareUrl && (
              <button
                type="button"
                onClick={handleShare}
                title={`Copy direct share link (${shareUrl})`}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#00D084]/15 hover:bg-[#00D084] hover:text-[#0F1115] dark:hover:text-[#0F1115] border border-[#00D084]/35 text-[#0F1115] px-3 py-1.5 text-xs font-bold transition-all cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#059669]" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
                <span className="hidden md:inline">
                  {copied ? 'Copied' : 'Share'}
                </span>
              </button>
            )}

            <div className="flex items-center gap-2.5 rounded-full bg-[#F5F6F8] border border-gray-200/80 pl-1.5 pr-3.5 py-1">
              <div
                className={`h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white ${
                  isTeacher ? 'bg-[#6366F1]' : 'bg-[#0F1115]'
                }`}
              >
                {user.avatarInitials ||
                  user.name
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="font-semibold text-[#0F1115] max-w-[82px] sm:max-w-[150px] truncate">
                  {user.name}
                </span>
                <span className="text-gray-300 hidden sm:inline">•</span>
                <span className="font-mono text-[11px] font-medium text-gray-500 hidden sm:inline">
                  {user.identifier}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white hover:bg-[#0F1115] hover:text-white hover:border-[#0F1115] text-gray-700 px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Log Out</span>
            </button>
          </div>
        </div>

        {/* Phone / Tablet / Compact Laptop Category Strip */}
        {!isTeacher && (
          <div className="xl:hidden pb-3 -mx-1 px-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {DOCUMENT_CATEGORIES.map((category) => {
              const Icon = CATEGORY_ICONS[category] || Layers;
              const isActive = activeCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => onCategoryChange(category)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#0F1115] text-white'
                      : 'bg-[#F5F6F8] text-gray-600 border border-gray-200/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {category}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </header>
  );
}
