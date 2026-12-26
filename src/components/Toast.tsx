import { AlertCircle, Check, Info, X } from 'lucide-react'

export type ToastTone = 'success' | 'error' | 'info'

export interface ToastState {
  message: string
  tone: ToastTone
}

interface ToastProps {
  toast: ToastState | null
  onDismiss: () => void
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null

  const isError = toast.tone === 'error'
  const isInfo = toast.tone === 'info'

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      className={`anim-rise-in fixed top-[72px] right-4 left-4 z-[60] mx-auto flex max-w-sm items-center justify-between gap-3 rounded-xl border bg-[var(--bg-card)] px-4 py-3 text-[13px] font-medium text-[var(--text-primary)] shadow-[var(--shadow-floating)] sm:left-auto sm:mx-0 lg:right-6 ${
        isError
          ? 'border-[var(--leechers)]/50'
          : isInfo
            ? 'border-[var(--accent)]/40'
            : 'border-[var(--border-strong)]'
      }`}
    >
      <span className="flex min-w-0 items-center gap-2">
        {isError ? (
          <AlertCircle
            size={15}
            strokeWidth={2}
            className="shrink-0 text-[var(--leechers)]"
            aria-hidden="true"
          />
        ) : isInfo ? (
          <Info
            size={15}
            strokeWidth={2}
            className="shrink-0 text-[var(--accent)]"
            aria-hidden="true"
          />
        ) : (
          <Check
            size={15}
            strokeWidth={2}
            className="shrink-0 text-[var(--seeders)]"
            aria-hidden="true"
          />
        )}
        <span className="break-words">{toast.message}</span>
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
