import { ReactNode, useEffect } from 'react';

interface AccessibleModalProps {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  maxWidthClass?: string;
  children: ReactNode;
}

export function AccessibleModal({
  open,
  onClose,
  labelledBy,
  maxWidthClass = 'max-w-lg',
  children,
}: AccessibleModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`bg-white border border-slate-200 rounded-2xl ${maxWidthClass} w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto shadow-xl tab-panel-enter`}
      >
        {children}
      </div>
    </div>
  );
}
