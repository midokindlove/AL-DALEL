import { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  targetLabel?: string;
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  targetLabel,
  confirmLabel,
  cancelLabel,
  busy = false,
  onConfirm,
  onClose,
}: ConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-[2px] p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        aria-describedby="confirm-modal-desc"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-[#272930] bg-[#141518] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#272930] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#DC4C46]/12 border border-[#DC4C46]/30 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 text-[#F2827D]" />
            </span>
            <h3 id="confirm-modal-title" className="text-base font-bold text-[#F4F1EA] truncate">
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={cancelLabel}
            className="p-1.5 rounded-lg text-[#A19E95] hover:text-[#F4F1EA] hover:bg-[#1B1D21] disabled:opacity-40 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <p id="confirm-modal-desc" className="text-sm text-[#A19E95] leading-relaxed">
            {description}
          </p>
          {targetLabel && (
            <div className="px-3.5 py-2.5 rounded-xl border border-[#272930] bg-[#0B0C0E] text-sm font-medium text-[#F4F1EA] break-words">
              {targetLabel}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#272930] bg-[#101216]/60 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[#272930] hover:border-[#3A3D47] text-xs font-medium text-[#F4F1EA] disabled:opacity-50 transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="px-5 py-2 rounded-lg bg-[#DC4C46] hover:bg-[#C43F39] text-white text-xs font-semibold disabled:opacity-60 transition-colors"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
