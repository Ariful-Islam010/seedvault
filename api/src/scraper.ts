import * as dgram from 'node:dgram'
import * as crypto from 'node:crypto'
import { bdecode } from './bencode'
import type { TrackerStatus } from './types'

export interface ScrapeResult {
  seeders: number | null
  leechers: number | null
  completed: number | null
  scrapedAtIso: string
  trackerStatuses: TrackerStatus[]
}

function encodeRawInfoHash(hexHash: string): string {
  const buf = Buffer.from(hexHash, 'hex')
  let out = ''
  for (const b of buf) {
    out += `%${b.toString(16).padStart(2, '0').toUpperCase()}`
  }
  return out
}

function toScrapeUrl(announceUrl: string): string | null {
  try {
    const idx = announceUrl.lastIndexOf('/')
    if (idx === -1) return null
    const tail = announceUrl.slice(idx + 1)
    if (tail.startsWith('announce')) {
      return announceUrl.slice(0, idx + 1) + tail.replace(/^announce/, 'scrape')
    }
    return null
  } catch {
    return null
  }
}

async function scrapeHttpTracker(infoHash: string, announceUrl: string, timeoutMs = 4000): Promise<TrackerStatus> {
  const started = Date.now()
  const scrapeBase = toScrapeUrl(announceUrl)
  if (!scrapeBase) {
    return { url: announceUrl, status: 'offline', error: 'Tracker does not support /scrape' }
  }
  const sep = scrapeBase.includes('?') ? '&' : '?'
  const scrapeUrl = `${scrapeBase}${sep}info_hash=${encodeRawInfoHash(infoHash)}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(scrapeUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SeedVault/2.0 (BitTorrent Scrape)' },
    })
    if (!res.ok) {
      return { url: announceUrl, status: 'offline', latencyMs: Date.now() - started, error: `HTTP ${res.status}` }
    }
    const arrayBuf = await res.arrayBuffer()
    const buf = Buffer.from(arrayBuf)
    const { value } = bdecode(buf)
    if (!value || typeof value !== 'object' || Buffer.isBuffer(value) || Array.isArray(value)) {
      return { url: announceUrl, status: 'offline', latencyMs: Date.now() - started, error: 'Invalid response' }
    }
    const files = value.files
    if (!files || typeof files !== 'object' || Buffer.isBuffer(files) || Array.isArray(files)) {
      return { url: announceUrl, status: 'offline', latencyMs: Date.now() - started, error: 'No files entry' }
    }
    const rawKey = Buffer.from(infoHash, 'hex').toString('utf8')
    const rawLatin = Buffer.from(infoHash, 'hex').toString('latin1')
    const entry =
      (files as Record<string, unknown>)[rawKey] ??
      (files as Record<string, unknown>)[rawLatin] ??
      Object.values(files)[0]
    if (!entry || typeof entry !== 'object' || Buffer.isBuffer(entry) || Array.isArray(entry)) {
      return { url: announceUrl, status: 'offline', latencyMs: Date.now() - started, error: 'Hash not tracked' }
    }
    const rec = entry as Record<string, unknown>
    const seeders = typeof rec.complete === 'number' ? rec.complete : 0
    const leechers = typeof rec.incomplete === 'number' ? rec.incomplete : 0
    const completed = typeof rec.downloaded === 'number' ? rec.downloaded : 0
    return {
      url: announceUrl,
      status: 'online',
      seeders,
      leechers,
      completed,
      latencyMs: Date.now() - started,
    }
  } catch (err) {
    return {
      url: announceUrl,
      status: 'offline',
      latencyMs: Date.now() - started,
      error: err instanceof Error && err.name === 'AbortError' ? 'Timeout' : 'Unreachable',
    }
  } finally {
    clearTimeout(timer)
  }
}

function scrapeUdpTracker(infoHash: string, announceUrl: string, timeoutMs = 3000): Promise<TrackerStatus> {
  const started = Date.now()
  return new Promise((resolve) => {
    let parsed: URL
    try {
      parsed = new URL(announceUrl)
    } catch {
      resolve({ url: announceUrl, status: 'offline', error: 'Invalid URL' })
      return
    }
    const host = parsed.hostname
    const port = Number(parsed.port) || 80
    const socket = dgram.createSocket('udp4')
    let settled = false

    const finish = (status: TrackerStatus) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        socket.close()
      } catch {
        // ignore
      }
      resolve(status)
    }

    const timer = setTimeout(() => {
      finish({ url: announceUrl, status: 'offline', latencyMs: Date.now() - started, error: 'Timeout' })
    }, timeoutMs)

    const txConnect = crypto.randomBytes(4).readUInt32BE(0)
    const txScrape = crypto.randomBytes(4).readUInt32BE(0)
    let stage: 'connect' | 'scrape' = 'connect'

    socket.on('error', () => {
      finish({ url: announceUrl, status: 'offline', latencyMs: Date.now() - started, error: 'UDP blocked/failed' })
    })

    socket.on('message', (msg) => {
      if (msg.length < 8) return
      const action = msg.readUInt32BE(0)
      const txId = msg.readUInt32BE(4)

      if (stage === 'connect' && action === 0 && txId === txConnect && msg.length >= 16) {
        const connectionId = msg.subarray(8, 16)
        const req = Buffer.alloc(36)
        connectionId.copy(req, 0)
        req.writeUInt32BE(2, 8) // scrape action
        req.writeUInt32BE(txScrape, 12)
        Buffer.from(infoHash, 'hex').copy(req, 16)
        stage = 'scrape'
        socket.send(req, port, host, (err) => {
          if (err) {
            finish({ url: announceUrl, status: 'offline', latencyMs: Date.now() - started, error: 'UDP send failed' })
          }
        })
      } else if (stage === 'scrape' && action === 2 && txId === txScrape && msg.length >= 20) {
        const seeders = msg.readUInt32BE(8)
        const completed = msg.readUInt32BE(12)
        const leechers = msg.readUInt32BE(16)
        finish({
          url: announceUrl,
          status: 'online',
          seeders,
          leechers,
          completed,
          latencyMs: Date.now() - started,
        })
      }
    })

    const connectReq = Buffer.alloc(16)
    connectReq.writeBigUInt64BE(0x41727101980n, 0) // BEP-15 magic constant
    connectReq.writeUInt32BE(0, 8) // connect action
    connectReq.writeUInt32BE(txConnect, 12)

    socket.send(connectReq, port, host, (err) => {
      if (err) {
        finish({ url: announceUrl, status: 'offline', latencyMs: Date.now() - started, error: 'UDP unreachable' })
      }
    })
  })
}

export async function scrapeTrackers(infoHash: string, trackers: string[]): Promise<ScrapeResult> {
  const unique = Array.from(new Set(trackers)).slice(0, 6)
  const scrapedAtIso = new Date().toISOString()

  if (unique.length === 0) {
    return { seeders: null, leechers: null, completed: null, scrapedAtIso, trackerStatuses: [] }
  }

  const statuses = await Promise.all(
    unique.map((url) =>
      url.toLowerCase().startsWith('udp://')
        ? scrapeUdpTracker(infoHash, url)
        : scrapeHttpTracker(infoHash, url),
    ),
  )

  const online = statuses.filter((s) => s.status === 'online')
  if (online.length === 0) {
    return { seeders: null, leechers: null, completed: null, scrapedAtIso, trackerStatuses: statuses }
  }

  return {
    seeders: Math.max(...online.map((s) => s.seeders ?? 0)),
    leechers: Math.max(...online.map((s) => s.leechers ?? 0)),
    completed: Math.max(...online.map((s) => s.completed ?? 0)),
    scrapedAtIso,
    trackerStatuses: statuses,
  }
}
