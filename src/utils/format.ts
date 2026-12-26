import type { Category } from '../types'

export const CATEGORY_META: Record<Category, { dotColor: string; short: string }> = {
  'Linux & OS': { dotColor: '#4cc38a', short: 'OS' },
  'Open Cinema': { dotColor: '#e07a2f', short: 'Cinema' },
  Software: { dotColor: '#5b9cf6', short: 'Apps' },
  Datasets: { dotColor: '#e0a82e', short: 'Data' },
  'Music & Audio': { dotColor: '#d96b98', short: 'Audio' },
  'Books & Docs': { dotColor: '#8d99ae', short: 'Docs' },
}

export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  return new Intl.NumberFormat('en-US').format(n)
}

export function formatCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const val = bytes / Math.pow(1024, idx)
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`
}

export function formatRelativeTime(iso: string | undefined): string {
  if (!iso) return '—'
  const ms = Date.now() - Date.parse(iso)
  if (!Number.isFinite(ms)) return '—'
  if (ms < 60_000) return 'just now'
  const mins = Math.floor(ms / 60_000)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 30) return `${days}d ago`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months}mo ago`
  return `${Math.floor(months / 12)}y ago`
}

export function getHealthPercent(
  seeders: number | null | undefined,
  leechers: number | null | undefined,
): number | null {
  if (seeders === null || seeders === undefined) return null
  if (seeders <= 0) return 0
  const l = leechers ?? 0
  const total = seeders + l
  const ratio = seeders / Math.max(total, 1)
  const swarmBonus = Math.min(seeders / 100, 1) * 0.25
  return Math.min(100, Math.round((ratio * 0.75 + swarmBonus) * 100))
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

export function buildMagnetUri(infoHash: string, title: string, trackers: string[]): string {
  const params = new URLSearchParams()
  params.set('dn', title)
  for (const tr of trackers.slice(0, 8)) {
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

export function triggerBinaryDownload(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/x-bittorrent' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
