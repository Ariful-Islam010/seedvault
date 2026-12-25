import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  FileText,
  Magnet,
  Radio,
  ShieldCheck,
  X,
} from 'lucide-react'
import type { TorrentEntry } from '../types'
import {
  CATEGORY_META,
  copyToClipboard,
  downloadTorrentMetadata,
  formatNumber,
  getHealthPercent,
} from '../utils/format'

interface TorrentDetailDrawerProps {
  torrent: TorrentEntry | null
  onClose: () => void
  onCopyMagnet: (torrent: TorrentEntry) => void
  onAddComment: (torrentId: string, author: string, body: string) => void
  onNotify: (message: string) => void
}

type DrawerTab = 'overview' | 'trackers' | 'comments'

export function TorrentDetailDrawer({
  torrent,
  onClose,
  onCopyMagnet,
  onAddComment,
  onNotify,
}: TorrentDetailDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('overview')
  const [hashCopied, setHashCopied] = useState(false)
  const [magnetCopied, setMagnetCopied] = useState(false)
  const [commentAuthor, setCommentAuthor] = useState('')
  const [commentBody, setCommentBody] = useState('')
  const [commentError, setCommentError] = useState('')
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setActiveTab('overview')
    setHashCopied(false)
    setMagnetCopied(false)
    setCommentError('')
  }, [torrent?.id])

  useEffect(() => {
    if (!torrent) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeBtnRef.current?.focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
        return
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )
        if (focusable.length === 0) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [torrent, onClose])

  if (!torrent) return null

  const meta = CATEGORY_META[torrent.category]
  const health = getHealthPercent(torrent.seeders, torrent.leechers)
  const totalPeers = Math.max(torrent.seeders + torrent.leechers, 1)
  const seederShare = Math.round((torrent.seeders / totalPeers) * 100)
  const maxActivity = Math.max(...torrent.peerActivity, 1)

  const handleCopyHash = async () => {
    const ok = await copyToClipboard(torrent.infoHash)
    if (ok) {
      setHashCopied(true)
      onNotify('SHA-1 infohash copied')
      setTimeout(() => setHashCopied(false), 1800)
    }
  }

  const handleCopyMagnetClick = () => {
    onCopyMagnet(torrent)
    setMagnetCopied(true)
    setTimeout(() => setMagnetCopied(false), 1800)
  }

  const handleDownloadClick = () => {
    downloadTorrentMetadata(torrent)
    onNotify('Downloaded torrent metadata descriptor')
  }

  const handleSubmitComment = (e: React.FormEvent) => {
    e.preventDefault()
    if (!commentBody.trim()) {
      setCommentError('Write a brief comment before posting.')
      return
    }
    onAddComment(
      torrent.id,
      commentAuthor.trim() || 'guest_peer',
      commentBody.trim(),
    )
    setCommentAuthor('')
    setCommentBody('')
    setCommentError('')
    onNotify('Comment posted')
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-torrent-title"
    >
      {/* Backdrop */}
      <div
        className="anim-fade-in fixed inset-0 bg-black/60"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <div
        ref={dialogRef}
        className="anim-drawer-right relative z-10 flex h-[100dvh] w-full max-w-[540px] flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-page)] shadow-[var(--shadow-floating)]"
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-deep)] px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: meta.dotColor }}
                  aria-hidden="true"
                />
                {torrent.category}
              </span>
              {torrent.verified && (
                <span className="inline-flex items-center gap-1 text-[var(--verified)]">
                  <ShieldCheck size={13} strokeWidth={1.6} aria-hidden="true" />
                  Verified
                </span>
              )}
              {torrent.freeleech && (
                <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--accent)]">
                  Freeleech
                </span>
              )}
            </div>
            <h2
              id="drawer-torrent-title"
              className="mt-1.5 text-[17px] leading-snug font-medium break-words text-[var(--text-primary)]"
            >
              {torrent.title}
            </h2>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="ui-interactive inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
          {/* Signature Moment: Swarm Health Visualizer */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                Swarm health telemetry
              </span>
              <span className="font-mono text-[13px] font-medium text-[var(--seeders)]">
                {health}% healthy
              </span>
            </div>

            {/* Ratio bar */}
            <div
              className="mt-2.5 flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]"
              role="img"
              aria-label={`${seederShare}% seeders and ${100 - seederShare}% leechers`}
            >
              <div
                className="h-full bg-[var(--seeders)]"
                style={{ width: `${seederShare}%` }}
              />
              <div
                className="h-full bg-[var(--leechers)]"
                style={{ width: `${100 - seederShare}%` }}
              />
            </div>

            {/* Numeric breakdown */}
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <div className="text-[12px] text-[var(--text-muted)]">Seeders</div>
                <div className="font-mono text-[15px] font-medium text-[var(--seeders)]">
                  {formatNumber(torrent.seeders)}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--text-muted)]">Leechers</div>
                <div className="font-mono text-[15px] font-medium text-[var(--leechers)]">
                  {formatNumber(torrent.leechers)}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--text-muted)]">Completed</div>
                <div className="font-mono text-[15px] font-medium text-[var(--text-primary)]">
                  {formatNumber(torrent.completed)}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--text-muted)]">Avg speed</div>
                <div className="font-mono text-[15px] font-medium text-[var(--text-primary)]">
                  {torrent.speedMbps.toFixed(1)} MB/s
                </div>
              </div>
            </div>

            {/* 12h peer activity SVG bar chart */}
            <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
              <div className="mb-2 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>12h peer availability</span>
                <span className="font-mono">Now</span>
              </div>
              <svg
                viewBox="0 0 240 48"
                className="h-12 w-full"
                role="img"
                aria-label="12 hour peer availability trend"
              >
                {torrent.peerActivity.map((val, idx) => {
                  const barW = 14
                  const gap = 6
                  const h = Math.max(4, Math.round((val / maxActivity) * 44))
                  const isLatest = idx === torrent.peerActivity.length - 1
                  return (
                    <rect
                      key={idx}
                      x={idx * (barW + gap)}
                      y={48 - h}
                      width={barW}
                      height={h}
                      rx={3}
                      fill={isLatest ? 'var(--accent)' : 'var(--border-strong)'}
                    />
                  )
                })}
              </svg>
            </div>
          </div>

          {/* Drawer Tabs */}
          <div
            role="tablist"
            aria-label="Torrent details"
            className="mt-5 flex border-b border-[var(--border-hairline)]"
          >
            {(
              [
                { id: 'overview', label: 'Overview & Files' },
                { id: 'trackers', label: `Trackers (${torrent.trackers.length})` },
                { id: 'comments', label: `Comments (${torrent.comments.length})` },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`ui-interactive -mb-px border-b-2 px-3 py-2.5 text-[13px] font-medium whitespace-nowrap ${
                    active
                      ? 'border-[var(--accent)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          {/* Tab Panels */}
          <div className="mt-4">
            {activeTab === 'overview' && (
              <div className="space-y-4">
                <p className="text-[14px] leading-relaxed text-[var(--text-secondary)]">
                  {torrent.description}
                </p>

                <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4 text-[13px]">
                  <div>
                    <dt className="text-[var(--text-muted)]">Total size</dt>
                    <dd className="mt-0.5 font-mono text-[var(--text-primary)]">
                      {torrent.sizeLabel}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">Added</dt>
                    <dd className="mt-0.5 font-mono text-[var(--text-primary)]">
                      {torrent.uploadedAt}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">Uploader</dt>
                    <dd className="mt-0.5 text-[var(--text-primary)]">
                      {torrent.uploader}{' '}
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        ({torrent.uploaderTrust})
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">License</dt>
                    <dd className="mt-0.5 text-[var(--text-primary)]">{torrent.license}</dd>
                  </div>
                </dl>

                {/* InfoHash */}
                <div>
                  <div className="mb-1.5 text-[12px] font-medium text-[var(--text-muted)]">
                    SHA-1 InfoHash
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-card)] p-2 pl-3">
                    <code className="min-w-0 flex-1 break-all font-mono text-[12px] text-[var(--text-primary)]">
                      {torrent.infoHash}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyHash}
                      aria-label="Copy infohash"
                      className="ui-interactive inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      {hashCopied ? (
                        <Check size={15} strokeWidth={1.7} className="text-[var(--seeders)]" />
                      ) : (
                        <Copy size={15} strokeWidth={1.5} />
                      )}
                    </button>
                  </div>
                </div>

                {/* Files list */}
                <div>
                  <div className="mb-2 text-[12px] font-medium text-[var(--text-muted)]">
                    Files ({torrent.files.length})
                  </div>
                  <ul className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)]">
                    {torrent.files.map((file) => (
                      <li
                        key={file.path}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px]"
                      >
                        <span className="flex min-w-0 items-center gap-2 text-[var(--text-primary)]">
                          <FileText
                            size={14}
                            strokeWidth={1.5}
                            className="shrink-0 text-[var(--text-muted)]"
                            aria-hidden="true"
                          />
                          <span className="truncate font-mono text-[12px]">
                            {file.path}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)]">
                          {file.size}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {activeTab === 'trackers' && (
              <ul className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)]">
                {torrent.trackers.map((tracker) => (
                  <li
                    key={tracker}
                    className="flex items-center justify-between gap-3 px-3.5 py-3"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Radio
                        size={14}
                        strokeWidth={1.5}
                        className="shrink-0 text-[var(--seeders)]"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 break-all font-mono text-[12px] text-[var(--text-primary)]">
                        {tracker}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-[var(--seeders)]">
                      Working
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {activeTab === 'comments' && (
              <div className="space-y-4">
                {torrent.comments.length === 0 ? (
                  <p className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4 text-[13px] text-[var(--text-muted)]">
                    No comments yet. Add a checksum confirmation or seeding report below.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {torrent.comments.map((c) => (
                      <li
                        key={c.id}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="font-medium text-[var(--text-primary)]">
                            {c.author}{' '}
                            <span className="font-mono font-normal text-[var(--text-muted)]">
                              ({c.trust})
                            </span>
                          </span>
                          <span className="font-mono text-[var(--text-muted)]">
                            {c.postedAt}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                          {c.body}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}

                <form
                  onSubmit={handleSubmitComment}
                  className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4"
                >
                  <div>
                    <label
                      htmlFor="comment-author"
                      className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
                    >
                      Handle (optional)
                    </label>
                    <input
                      id="comment-author"
                      type="text"
                      value={commentAuthor}
                      onChange={(e) => setCommentAuthor(e.target.value)}
                      placeholder="peer_node"
                      className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="comment-body"
                      className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
                    >
                      Comment
                    </label>
                    <textarea
                      id="comment-body"
                      rows={3}
                      value={commentBody}
                      onChange={(e) => {
                        setCommentBody(e.target.value)
                        if (commentError) setCommentError('')
                      }}
                      placeholder="Share SHA256 verification status or peer speeds"
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] p-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[14px]"
                    />
                    {commentError && (
                      <p className="mt-1 text-[12px] text-[var(--leechers)]">
                        {commentError}
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="ui-interactive inline-flex h-10 w-full items-center justify-center rounded-lg bg-[var(--bg-raised)] px-4 text-[14px] font-medium text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] sm:w-auto"
                  >
                    Post comment
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer Action Bar */}
        <div
          className="flex shrink-0 flex-col gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-deep)] px-4 py-3 sm:flex-row sm:px-6"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            onClick={handleCopyMagnetClick}
            className="ui-interactive inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-[14px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
          >
            {magnetCopied ? (
              <>
                <Check size={16} strokeWidth={1.8} />
                <span>Magnet copied</span>
              </>
            ) : (
              <>
                <Magnet size={16} strokeWidth={1.6} />
                <span>Copy magnet URI</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadClick}
            className="ui-interactive inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] px-4 text-[14px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Download size={16} strokeWidth={1.5} />
            <span>Download .torrent</span>
          </button>
        </div>
      </div>
    </div>
  )
}
