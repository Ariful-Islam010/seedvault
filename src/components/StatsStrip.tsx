import type { TorrentEntry } from '../types'
import { formatBytes, formatCompact, formatNumber } from '../utils/format'

interface StatsStripProps {
  torrents: TorrentEntry[]
}

export function StatsStrip({ torrents }: StatsStripProps) {
  const totalSeeders = torrents.reduce((sum, t) => sum + t.seeders, 0)
  const totalLeechers = torrents.reduce((sum, t) => sum + t.leechers, 0)
  const totalBytes = torrents.reduce((sum, t) => sum + t.sizeBytes, 0)
  const verifiedCount = torrents.filter((t) => t.verified).length
  const uniqueUploaders = new Set(
    torrents.filter((t) => t.uploaderTrust !== 'Member').map((t) => t.uploader),
  ).size

  const cards = [
    {
      label: 'Indexed torrents',
      value: formatNumber(torrents.length),
      meta: `${verifiedCount} verified`,
    },
    {
      label: 'Active seeders',
      value: formatCompact(totalSeeders),
      meta: `${formatCompact(totalLeechers)} leechers`,
      valueClass: 'text-[var(--seeders)]',
    },
    {
      label: 'Swarm volume',
      value: formatBytes(totalBytes),
      meta: 'Open & PD media',
    },
    {
      label: 'Verified uploaders',
      value: formatNumber(uniqueUploaders),
      meta: 'Core mirrors',
    },
  ]

  return (
    <section
      aria-label="Directory statistics"
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
    >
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
