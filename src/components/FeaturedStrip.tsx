import { ArrowUpRight, ShieldCheck } from 'lucide-react'
import type { TorrentEntry } from '../types'
import { CATEGORY_META, formatNumber } from '../utils/format'

interface FeaturedStripProps {
  torrents: TorrentEntry[]
  onInspect: (torrent: TorrentEntry) => void
}

export function FeaturedStrip({ torrents, onInspect }: FeaturedStripProps) {
  const featured = torrents.filter((t) => t.featured).slice(0, 3)
  if (featured.length === 0) return null

  return (
    <section aria-label="Featured verified releases">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-medium text-[var(--text-primary)]">
          Featured releases
        </h2>
        <span className="hidden text-[12px] text-[var(--text-muted)] sm:inline">
          Mirrored &amp; checksum verified
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {featured.map((item) => {
          const meta = CATEGORY_META[item.category]
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onInspect(item)}
              className="ui-interactive group flex min-w-0 flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4 text-left hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 text-[12px] text-[var(--text-secondary)]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: meta.dotColor }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.category}</span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 text-[12px] text-[var(--verified)]">
                  <ShieldCheck size={14} strokeWidth={1.6} aria-hidden="true" />
                  <span>Verified</span>
                </span>
              </div>

              <h3 className="mt-2.5 line-clamp-2 min-w-0 text-[15px] leading-snug font-medium text-[var(--text-primary)]">
                {item.title}
              </h3>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {item.subtags.slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    className="rounded border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--text-secondary)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>

              <div className="mt-4 flex flex-1 flex-col justify-end">
                <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-3 text-[12px]">
                <div className="flex items-center gap-3 font-mono">
                  <span className="text-[var(--text-secondary)]">{item.sizeLabel}</span>
                  <span className="text-[var(--seeders)]">
                    {formatNumber(item.seeders)} S
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[var(--text-muted)] transition-colors group-hover:text-[var(--text-primary)]">
                  Inspect
                  <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true" />
                </span>
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}
