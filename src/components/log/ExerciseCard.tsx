import React from 'react';
import { GripVertical, MoreVertical } from 'lucide-react';

export interface ExerciseCardProps {
  dragRowId: string;
  exerciseName: string;
  index: number;
  totalCount: number;
  isDragging: boolean;
  isDropTarget: boolean;
  isRotatingActive?: boolean;
  isExpanded?: boolean;
  compact?: boolean;
  onDragPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onDragPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onDragPointerEnd: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onOpenMenu?: () => void;
  menuOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const ExerciseCard: React.FC<ExerciseCardProps> = ({
  dragRowId,
  exerciseName,
  totalCount,
  isDragging,
  isDropTarget,
  isRotatingActive = false,
  compact = false,
  onDragPointerDown,
  onDragPointerMove,
  onDragPointerEnd,
  onOpenMenu,
  menuOpen = false,
  className = '',
  children,
}) => {
  const surfaceClass = isRotatingActive
    ? 'bg-orange-500/10 border-orange-500 ring-2 ring-orange-500/25 shadow-sm'
    : 'bg-slate-50/75 dark:bg-slate-800/40 border-slate-200/75 dark:border-slate-700/70';

  const dragFeedbackClass = isDragging
    ? 'opacity-50 scale-[0.985] shadow-lg'
    : isDropTarget
    ? 'ring-2 ring-orange-500 border-orange-500/70'
    : '';

  return (
    <div
      data-exercise-drag-row={dragRowId}
      className={`rounded-2xl border transition-all ${
        compact ? 'p-2.5' : 'p-3.5'
      } ${surfaceClass} ${dragFeedbackClass} ${className}`.trim()}
    >
      {totalCount > 1 && onOpenMenu ? (
        <div className="flex items-start gap-1.5">
          <button
            type="button"
            aria-label={`Drag to reorder ${exerciseName}`}
            title="Drag to reorder"
            onPointerDown={onDragPointerDown}
            onPointerMove={onDragPointerMove}
            onPointerUp={onDragPointerEnd}
            onPointerCancel={onDragPointerEnd}
            className="min-w-9 min-h-9 -ml-1 rounded-xl flex items-center justify-center text-slate-400 hover:text-orange-500 active:text-orange-500 touch-none cursor-grab active:cursor-grabbing shrink-0"
          >
            <GripVertical className="w-4 h-4" />
          </button>
          <div className="min-w-0 flex-1">{children}</div>
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label={`Exercise options for ${exerciseName}`}
            aria-expanded={menuOpen}
            title="Exercise options"
            className="min-w-9 min-h-9 -mr-1 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 shrink-0 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      ) : (
        children
      )}
    </div>
  );
};
