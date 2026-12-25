import { Check, X } from 'lucide-react'

interface ToastProps {
  message: string | null
  onDismiss: () => void
}

export function Toast({ message, onDismiss }: ToastProps) {
  if (!message) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="anim-rise-in fixed right-4 bottom-20 left-4 z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 py-3 text-[13px] font-medium text-[var(--text-primary)] shadow-[var(--shadow-floating)] sm:left-auto sm:mx-0 lg:right-6 lg:bottom-6"
    >
      <span className="flex min-w-0 items-center gap-2">
        <Check
          size={15}
          strokeWidth={2}
          className="shrink-0 text-[var(--seeders)]"
          aria-hidden="true"
        />
        <span className="truncate">{message}</span>
      </span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="ui-interactive inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]"
      >
        <X size={14} strokeWidth={1.5} />
      </button>
    </div>
  )
}
