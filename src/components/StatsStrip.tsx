import type { TorrentEntry } from '../types'
import { formatBytes, formatCompact, formatNumber } from '../utils/format'

interface StatsStripProps {
  torrents: TorrentEntry[]
}

export function StatsStrip({ torrents }: StatsStripProps) {
  const knownSeeders = torrents.filter((t) => typeof t.seeders === 'number')
  const totalSeeders = knownSeeders.reduce((sum, t) => sum + (t.seeders ?? 0), 0)
  const knownLeechers = torrents.filter((t) => typeof t.leechers === 'number')
  const totalLeechers = knownLeechers.reduce((sum, t) => sum + (t.leechers ?? 0), 0)
  const totalBytes = torrents.reduce((sum, t) => sum + (t.sizeBytes ?? 0), 0)
  const totalDownloads = torrents.reduce((sum, t) => sum + (t.downloads ?? 0), 0)
  const withFiles = torrents.filter((t) => t.hasTorrentFile).length

  const cards = [
    {
      label: 'Indexed torrents',
      value: formatNumber(torrents.length),
      meta: `${withFiles} with .torrent`,
    },
    {
      label: 'Live seeders',
      value: knownSeeders.length > 0 ? formatCompact(totalSeeders) : '—',
      meta: knownLeechers.length > 0 ? `${formatCompact(totalLeechers)} leechers` : 'Unscraped',
      valueClass: 'text-[var(--seeders)]',
    },
    {
      label: 'Total size',
      value: totalBytes > 0 ? formatBytes(totalBytes) : '—',
      meta: 'Verified files',
    },
    {
      label: 'Downloads',
      value: formatNumber(totalDownloads),
      meta: 'Magnet & .torrent',
    },
  ]

  return (
    <section aria-label="Directory statistics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((card) => (
        <div
          key={card.label}
          className="flex flex-col justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-4"
        >
          <span className="text-[12px] text-[var(--text-muted)]">{card.label}</span>
          <div
            className={`mt-2 font-mono text-[24px] leading-none font-medium tracking-tight sm:text-[28px] ${
              card.valueClass ?? 'text-[var(--text-primary)]'
            }`}
          >
            {card.value}
          </div>
          <span className="mt-2 truncate text-[12px] text-[var(--text-secondary)]">
            {card.meta}
          </span>
        </div>
      ))}
    </section>
  )
}
