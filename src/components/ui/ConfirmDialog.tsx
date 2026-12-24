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
      <p className="text-sm leading-relaxed text-[var(--text-muted)]">
        {description}
      </p>
      <div className="mt-6 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="h-10 rounded-xl px-4 text-sm font-medium text-[var(--text-muted)] transition hover:bg-neutral-100 hover:text-[var(--text-primary)] dark:hover:bg-neutral-800"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`h-10 rounded-xl px-5 text-sm font-bold transition ${
            tone === 'danger'
              ? 'bg-[var(--status-critical)] text-white hover:opacity-90'
              : 'bg-[var(--brand-honey)] text-[#111111] hover:bg-[var(--brand-nectar)]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </BottomSheet>
  );
}
