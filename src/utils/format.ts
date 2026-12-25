import type { Category, TorrentEntry } from '../types'

export const CATEGORY_META: Record<Category, { dotColor: string; short: string }> = {
  'Linux & OS': { dotColor: '#4cc38a', short: 'OS' },
  'Open Cinema': { dotColor: '#e07a2f', short: 'Cinema' },
  Software: { dotColor: '#5b9cf6', short: 'Apps' },
  Datasets: { dotColor: '#e0a82e', short: 'Data' },
  'Music & Audio': { dotColor: '#d96b98', short: 'Audio' },
  'Books & Docs': { dotColor: '#8d99ae', short: 'Docs' },
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(n)
}

export function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const val = bytes / Math.pow(1024, idx)
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`
}

export function parseSizeToBytes(input: string): number {
  const match = input.trim().match(/^(\d+(?:\.\d+)?)\s*(B|KB|MB|GB|TB)$/i)
  if (!match) return 0
  const val = parseFloat(match[1])
  const unit = match[2].toUpperCase()
  const mult: Record<string, number> = {
    B: 1,
    KB: 1024,
    MB: 1024 ** 2,
    GB: 1024 ** 3,
    TB: 1024 ** 4,
  }
  return Math.round(val * (mult[unit] ?? 1))
}

export function getHealthPercent(seeders: number, leechers: number): number {
  if (seeders <= 0) return 0
  const total = seeders + leechers
  const ratio = seeders / Math.max(total, 1)
  const swarmBonus = Math.min(seeders / 200, 1) * 0.25
  return Math.min(100, Math.round((ratio * 0.75 + swarmBonus) * 100))
}

export function buildMagnetUri(infoHash: string, title: string, trackers: string[]): string {
  const params = new URLSearchParams()
  params.set('dn', title)
  for (const tr of trackers) {
    params.append('tr', tr)
  }
  return `magnet:?xt=urn:btih:${infoHash.toLowerCase()}&${params.toString()}`
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.left = '-9999px'
      document.body.appendChild(textarea)
      textarea.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(textarea)
      return ok
    } catch {
      return false
    }
  }
}

export function downloadTorrentMetadata(torrent: TorrentEntry): void {
  const lines = [
    `# SeedVault Torrent Metadata Descriptor`,
    `Title: ${torrent.title}`,
    `Category: ${torrent.category}`,
    `License: ${torrent.license}`,
    `InfoHash (SHA-1): ${torrent.infoHash}`,
    `Size: ${torrent.sizeLabel} (${torrent.sizeBytes} bytes)`,
    `Uploader: ${torrent.uploader} (${torrent.uploaderTrust})`,
    `Verified: ${torrent.verified ? 'Yes' : 'No'}`,
    ``,
    `Magnet URI:`,
    torrent.magnetUri,
    ``,
    `Trackers:`,
    ...torrent.trackers.map((t) => `  - ${t}`),
    ``,
    `Files:`,
    ...torrent.files.map((f) => `  - ${f.path} (${f.size})`),
    ``,
  ]
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const slug = torrent.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64)
  const a = document.createElement('a')
  a.href = url
  a.download = `${slug}.torrent.txt`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
