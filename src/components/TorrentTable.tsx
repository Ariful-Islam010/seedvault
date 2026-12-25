import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Magnet,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import type { SortKey, StatusFilter, TorrentEntry } from '../types'
import {
  CATEGORY_META,
  formatNumber,
  getHealthPercent,
} from '../utils/format'

interface TorrentTableProps {
  torrents: TorrentEntry[]
  totalMatches: number
  page: number
  pageSize: number
  selectedId: string | null
  statusFilter: StatusFilter
  sortBy: SortKey
  onStatusFilterChange: (filter: StatusFilter) => void
  onSortChange: (sort: SortKey) => void
  onPageChange: (page: number) => void
  onSelectTorrent: (torrent: TorrentEntry, opener?: HTMLElement | null) => void
  onCopyMagnet: (torrent: TorrentEntry) => void
  onResetFilters: () => void
  heading: string
  subtitle?: string
}

const STATUS_OPTIONS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'verified', label: 'Verified' },
  { id: 'freeleech', label: 'Freeleech' },
]

export function TorrentTable({
  torrents,
  totalMatches,
  page,
  pageSize,
  selectedId,
  statusFilter,
  sortBy,
  onStatusFilterChange,
  onSortChange,
  onPageChange,
  onSelectTorrent,
  onCopyMagnet,
  onResetFilters,
  heading,
  subtitle,
}: TorrentTableProps) {
  const totalPages = Math.max(1, Math.ceil(totalMatches / pageSize))
  const startIdx = totalMatches === 0 ? 0 : (page - 1) * pageSize + 1
  const endIdx = Math.min(totalMatches, page * pageSize)

  return (
    <section aria-label={heading} className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-[16px] font-medium text-[var(--text-primary)]">{heading}</h2>
          {subtitle && (
            <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">{subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filter Chips */}
          <div
            role="group"
            aria-label="Filter by verification status"
            className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-card)] p-1"
          >
            {STATUS_OPTIONS.map((opt) => {
              const active = statusFilter === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onStatusFilterChange(opt.id)}
                  className={`ui-interactive h-8 rounded-md px-3 text-[13px] whitespace-nowrap ${
                    active
                      ? 'bg-[var(--bg-raised)] font-medium text-[var(--text-primary)] shadow-[var(--inset-highlight)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          {/* Sort Select */}
          <div className="relative flex items-center">
            <SlidersHorizontal
              size={14}
              strokeWidth={1.5}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 text-[var(--text-muted)]"
            />
            <label htmlFor="sort-select" className="sr-only">
              Sort torrents
            </label>
            <select
              id="sort-select"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortKey)}
              className="ui-interactive h-10 cursor-pointer rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-card)] pl-8 pr-3 text-[14px] text-[var(--text-primary)] hover:border-[var(--border-strong)] focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="seeders">Sort: Seeders</option>
              <option value="newest">Sort: Newest</option>
              <option value="size">Sort: Size</option>
              <option value="leechers">Sort: Leechers</option>
              <option value="completed">Sort: Completed</option>
            </select>
          </div>
        </div>
      </div>

      {/* Empty state */}
      {torrents.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] px-6 py-12 text-center">
          <p className="text-[15px] font-medium text-[var(--text-primary)]">
            No matching torrents found
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">
            Adjust your search query, category, or status filter to view more entries.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="ui-interactive mt-4 inline-flex h-10 items-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-raised)] px-4 text-[14px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table View (md+) */}
          <div className="hidden overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] md:block">
            <div
              className="table-scroll"
              tabIndex={0}
              role="region"
              aria-label="Torrent directory table"
            >
              <table className="w-full min-w-[780px] border-collapse text-left text-[14px]">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-deep)]/60 text-[12px] font-medium text-[var(--text-muted)]">
                    <th className="py-3 pl-4 pr-3 font-medium">Name</th>
                    <th className="w-[88px] px-3 py-3 text-right font-medium">Size</th>
                    <th className="w-[72px] px-3 py-3 text-right font-medium">Seeders</th>
                    <th className="w-[76px] px-3 py-3 text-right font-medium">Leechers</th>
                    <th className="w-[84px] px-3 py-3 font-medium">Health</th>
                    <th className="w-[82px] px-3 py-3 text-right font-medium">Added</th>
                    <th className="hidden w-[132px] px-3 py-3 font-medium lg:table-cell">
                      Uploader
                    </th>
                    <th className="w-[60px] py-3 pl-2 pr-4 text-right font-medium">
                      <span className="sr-only">Magnet</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {torrents.map((t) => {
                    const meta = CATEGORY_META[t.category]
                    const health = getHealthPercent(t.seeders, t.leechers)
                    const isSelected = selectedId === t.id
                    return (
                      <tr
                        key={t.id}
                        className={`ui-interactive group ${
                          isSelected
                            ? 'bg-[var(--bg-selected)]'
                            : 'hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <td className="py-3 pl-4 pr-3">
                          <div className="flex min-w-0 flex-col gap-1">
                            <button
                              type="button"
                              onClick={(e) => onSelectTorrent(t, e.currentTarget)}
                              className="inline-flex min-w-0 items-start gap-2 text-left text-[14px] font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
                            >
                              <span
                                className="mt-[7px] h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: meta.dotColor }}
                                aria-hidden="true"
                              />
                              <span className="line-clamp-1 break-words">{t.title}</span>
                            </button>

                            <div className="flex flex-wrap items-center gap-1.5 pl-4 text-[12px] text-[var(--text-muted)]">
                              <span>{t.category}</span>
                              {t.verified && (
                                <span
                                  className="inline-flex items-center gap-1 text-[var(--verified)]"
                                  title="Checksum verified"
                                >
                                  <ShieldCheck size={12} strokeWidth={1.7} aria-hidden="true" />
                                  <span>Verified</span>
                                </span>
                              )}
                              {t.freeleech && (
                                <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--accent)]">
                                  FL
                                </span>
                              )}
                              {t.subtags.slice(0, 2).map((tag) => (
                                <span
                                  key={tag}
                                  className="rounded border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--text-secondary)]"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-[13px] text-[var(--text-secondary)]">
                          {t.sizeLabel}
                        </td>

                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-[13px] font-medium text-[var(--seeders)]">
                          {formatNumber(t.seeders)}
                        </td>

                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-[13px] text-[var(--leechers)]">
                          {formatNumber(t.leechers)}
                        </td>

                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <div
                              className="h-1.5 w-12 overflow-hidden rounded-full bg-[var(--bg-raised)]"
                              aria-label={`Swarm health ${health}%`}
                            >
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${health}%`,
                                  backgroundColor:
                                    health >= 70
                                      ? 'var(--seeders)'
                                      : health >= 40
                                        ? 'var(--verified)'
                                        : 'var(--leechers)',
                                }}
                              />
                            </div>
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">
                              {health}%
                            </span>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-[12px] text-[var(--text-muted)]">
                          {t.uploadedAt}
                        </td>

                        <td className="hidden px-3 py-3 lg:table-cell">
                          <span className="truncate text-[13px] text-[var(--text-secondary)]">
                            {t.uploader}
                          </span>
                        </td>

                        <td className="py-3 pl-2 pr-4 text-right">
                          <button
                            type="button"
                            onClick={() => onCopyMagnet(t)}
                            aria-label={`Copy magnet link for ${t.title}`}
                            title="Copy magnet URI"
                            className="ui-interactive inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                          >
                            <Magnet size={15} strokeWidth={1.5} />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Stacked Card List (< md) */}
          <div className="grid grid-cols-1 gap-2.5 md:hidden">
            {torrents.map((t) => {
              const meta = CATEGORY_META[t.category]
              const health = getHealthPercent(t.seeders, t.leechers)
              const isSelected = selectedId === t.id
              return (
                <article
                  key={t.id}
                  className={`rounded-xl border p-3.5 ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--bg-selected)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-card)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="flex min-w-0 items-center gap-1.5 text-[var(--text-secondary)]">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: meta.dotColor }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{t.category}</span>
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      {t.verified && (
                        <span className="inline-flex items-center gap-1 text-[var(--verified)]">
                          <ShieldCheck size={13} strokeWidth={1.6} aria-hidden="true" />
                          <span>Verified</span>
                        </span>
                      )}
                      {t.freeleech && (
                        <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--accent)]">
                          FL
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => onSelectTorrent(t, e.currentTarget)}
                    className="mt-2 block w-full min-w-0 text-left text-[15px] leading-snug font-medium break-words text-[var(--text-primary)]"
                  >
                    {t.title}
                  </button>

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[12px]">
                    <span className="text-[var(--text-secondary)]">{t.sizeLabel}</span>
                    <span className="text-[var(--seeders)]">
                      {formatNumber(t.seeders)} S
                    </span>
                    <span className="text-[var(--leechers)]">
                      {formatNumber(t.leechers)} L
                    </span>
                    <span className="text-[var(--text-muted)]">{health}% health</span>
                    <span className="text-[var(--text-muted)]">{t.uploadedAt}</span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border-hairline)] pt-3">
                    <button
                      type="button"
                      onClick={(e) => onSelectTorrent(t, e.currentTarget)}
                      className="ui-interactive inline-flex h-11 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[13px] font-medium text-[var(--text-primary)]"
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={() => onCopyMagnet(t)}
                      className="ui-interactive inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-[13px] font-medium text-[var(--on-accent)]"
                    >
                      <Copy size={14} strokeWidth={1.7} />
                      <span>Magnet</span>
                    </button>
                  </div>
                </article>
              )
            })}
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-col items-center justify-between gap-3 pt-1 text-[13px] text-[var(--text-muted)] sm:flex-row">
            <span className="font-mono">
              Showing {startIdx}–{endIdx} of {totalMatches}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
                aria-label="Previous page"
                className="ui-interactive inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3 text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-raised)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={15} strokeWidth={1.5} />
                <span>Prev</span>
              </button>
              <span className="px-2 font-mono text-[12px] text-[var(--text-secondary)]">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => onPageChange(page + 1)}
                aria-label="Next page"
                className="ui-interactive inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3 text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-raised)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight size={15} strokeWidth={1.5} />
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
