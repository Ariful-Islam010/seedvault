import { useState } from 'react'
import { ArrowBigUp, CheckCircle2, Plus } from 'lucide-react'
import type { Category, TorrentRequest } from '../types'
import { CATEGORIES } from '../data/torrents'
import { CATEGORY_META } from '../utils/format'

interface RequestsViewProps {
  requests: TorrentRequest[]
  onToggleVote: (id: string) => void
  onCreateRequest: (req: Omit<TorrentRequest, 'id' | 'votes' | 'requestedAt' | 'status'>) => void
}

export function RequestsView({
  requests,
  onToggleVote,
  onCreateRequest,
}: RequestsViewProps) {
  const [formOpen, setFormOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Category>('Linux & OS')
  const [notes, setNotes] = useState('')
  const [requestedBy, setRequestedBy] = useState('')
  const [error, setError] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      setError('Enter the release title you are requesting.')
      return
    }
    onCreateRequest({
      title: title.trim(),
      category,
      notes: notes.trim() || 'Prefer verified checksums and open-license distribution.',
      requestedBy: requestedBy.trim() || 'community_member',
      bountyLabel: '1.5x Ratio',
    })
    setTitle('')
    setNotes('')
    setRequestedBy('')
    setError('')
    setFormOpen(false)
  }

  return (
    <section className="anim-rise-in space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[24px] font-medium tracking-tight text-[var(--text-primary)]">
            Community requests
          </h1>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            Vote on open-source archives, Linux mirrors, and public-domain releases to prioritize seeding.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="ui-interactive inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
        >
          <Plus size={16} strokeWidth={1.8} />
          <span>{formOpen ? 'Cancel' : 'Submit request'}</span>
        </button>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="anim-rise-in space-y-4 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-4 sm:p-5"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="req-title"
                className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
              >
                Release title
              </label>
              <input
                id="req-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                  if (error) setError('')
                }}
                placeholder="e.g. Alpine Linux 3.21 Extended ISO"
                className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
              />
              {error && <p className="mt-1 text-[12px] text-[var(--leechers)]">{error}</p>}
            </div>

            <div>
              <label
                htmlFor="req-category"
                className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
              >
                Category
              </label>
              <select
                id="req-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as Category)}
                className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="req-notes"
                className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
              >
                Verification notes
              </label>
              <input
                id="req-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Include official checksum or source URL"
                className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
              />
            </div>

            <div>
              <label
                htmlFor="req-author"
                className="mb-1.5 block text-[13px] font-medium text-[var(--text-primary)]"
              >
                Your handle
              </label>
              <input
                id="req-author"
                type="text"
                value={requestedBy}
                onChange={(e) => setRequestedBy(e.target.value)}
                placeholder="peer_handle"
                className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="ui-interactive inline-flex h-11 w-full items-center justify-center rounded-lg bg-[var(--accent)] px-5 text-[14px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] sm:w-auto"
            >
              Publish request
            </button>
          </div>
        </form>
      )}

      <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)]">
        {requests.map((req) => {
          const meta = CATEGORY_META[req.category]
          const isFilled = req.status === 'Filled'
          return (
            <div
              key={req.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-start gap-3">
                <button
                  type="button"
                  onClick={() => onToggleVote(req.id)}
                  aria-pressed={Boolean(req.upvoted)}
                  aria-label={`Upvote ${req.title}`}
                  className={`ui-interactive flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-lg border text-[12px] font-mono ${
                    req.upvoted
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <ArrowBigUp size={16} strokeWidth={1.6} aria-hidden="true" />
                  <span>{req.votes}</span>
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: meta.dotColor }}
                        aria-hidden="true"
                      />
                      {req.category}
                    </span>
                    <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--text-secondary)]">
                      {req.bountyLabel}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-[11px] ${
                        isFilled ? 'text-[var(--seeders)]' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {isFilled && <CheckCircle2 size={12} strokeWidth={1.7} aria-hidden="true" />}
                      {req.status}
                    </span>
                  </div>

                  <h3 className="mt-1 text-[15px] font-medium break-words text-[var(--text-primary)]">
                    {req.title}
                  </h3>
                  <p className="mt-0.5 max-w-prose text-[13px] text-[var(--text-secondary)]">
                    {req.notes}
                  </p>
                  <div className="mt-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                    Requested by {req.requestedBy} · {req.requestedAt}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
