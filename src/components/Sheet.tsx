import React from 'react';
import { X } from 'lucide-react';
import { ModalPortal } from './ModalPortal';

export interface SheetProps {
  open: boolean;
  onClose?: () => void;
  tier?: 'primary' | 'nested';
  /** Max-width Tailwind class on desktop, e.g. 'max-w-md', 'max-w-lg', 'max-w-2xl' */
  maxWidthClass?: string;
  /** Optional override for vertical max-height */
  maxHeightClass?: string;
  /** Show subtle drag handle bar on mobile bottom-sheet presentation */
  showHandle?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const Sheet: React.FC<SheetProps> = ({
  open,
  onClose,
  tier = 'primary',
  maxWidthClass = 'max-w-lg',
  maxHeightClass = 'max-h-[90vh] sm:max-h-[88vh]',
  showHandle = true,
  className = '',
  children,
}) => {
  return (
    <ModalPortal open={open} onClose={onClose} tier={tier} sheetOnMobile>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidthClass} ${maxHeightClass} flex flex-col overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl ${className}`.trim()}
      >
        {showHandle && (
          <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
            <span
              aria-hidden="true"
              className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700"
            />
          </div>
        )}
        {children}
      </div>
    </ModalPortal>
  );
};

export interface SheetHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  trailing?: React.ReactNode;
  className?: string;
}

export const SheetHeader: React.FC<SheetHeaderProps> = ({
  title,
  subtitle,
  icon,
  onClose,
  closeLabel = 'Close modal',
  trailing,
  className = '',
}) => {
  return (
    <div
      className={`px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 ${className}`.trim()}
    >
      <div className="flex items-center gap-3 min-w-0">
        {icon && <div className="shrink-0">{icon}</div>}
        <div className="min-w-0">
          <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
            {title}
          </h3>
          {subtitle && (
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
              {subtitle}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {trailing}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            title={closeLabel}
            className="tactile-btn min-w-9 min-h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
};
