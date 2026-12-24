import { BottomSheet } from './BottomSheet';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'honey' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'honey',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <BottomSheet isOpen={isOpen} onClose={onCancel} title={title}>
      <p className="text-sm text-[var(--text-muted)]">{description}</p>
      <div className="mt-5 flex gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          className="h-12 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-sm font-semibold text-[var(--text-primary)] transition hover:opacity-90"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`h-12 flex-1 rounded-xl px-4 text-sm font-bold transition ${
            tone === 'danger'
              ? 'bg-[var(--status-critical)] text-white hover:opacity-90'
              : 'bg-[var(--brand-honey)] text-[#0F0F12] hover:bg-[var(--brand-nectar)]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </BottomSheet>
  );
}
