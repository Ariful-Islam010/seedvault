export type BencodeValue =
  | number
  | Uint8Array
  | BencodeValue[]
  | { [key: string]: BencodeValue }

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: false })

export const DEFAULT_PUBLIC_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'https://tracker.bt4g.com:443/announce',
]

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0
  for (const c of chunks) total += c.length
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const len = Math.min(a.length, b.length)
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return a.length - b.length
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const val = bytes / Math.pow(1024, idx)
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(2)} ${units[idx]}`
}

export function bencodeBytes(value: BencodeValue): Uint8Array {
  if (typeof value === 'number') {
    return encoder.encode(`i${Math.trunc(value)}e`)
  }
  if (value instanceof Uint8Array) {
    return concatBytes([encoder.encode(`${value.length}:`), value])
  }
  if (Array.isArray(value)) {
    const parts: Uint8Array[] = [encoder.encode('l')]
    for (const item of value) parts.push(bencodeBytes(item))
    parts.push(encoder.encode('e'))
    return concatBytes(parts)
  }
  if (typeof value === 'object' && value !== null) {
    const parts: Uint8Array[] = [encoder.encode('d')]
    const keyed = Object.keys(value).map((k) => ({ key: k, kb: encoder.encode(k) }))
    keyed.sort((a, b) => compareBytes(a.kb, b.kb))
    for (const { key, kb } of keyed) {
      parts.push(encoder.encode(`${kb.length}:`), kb, bencodeBytes(value[key]))
    }
    parts.push(encoder.encode('e'))
    return concatBytes(parts)
  }
  throw new Error('Unsupported bencode value')
}

interface DecodeRes {
  value: BencodeValue
  next: number
  infoRange?: [number, number]
}

function decodeAt(buf: Uint8Array, offset: number, captureTopInfo = false): DecodeRes {
  if (offset >= buf.length) throw new Error('Unexpected end of bencode data')
  const byte = buf[offset]

  if (byte === 0x69) {
    const end = buf.indexOf(0x65, offset + 1)
    if (end === -1) throw new Error('Unterminated bencode integer')
    const str = decoder.decode(buf.subarray(offset + 1, end))
    return { value: Number(str), next: end + 1 }
  }
  if (byte === 0x6c) {
    const list: BencodeValue[] = []
    let pos = offset + 1
    while (pos < buf.length && buf[pos] !== 0x65) {
      const item = decodeAt(buf, pos, false)
      list.push(item.value)
      pos = item.next
    }
    if (pos >= buf.length) throw new Error('Unterminated bencode list')
    return { value: list, next: pos + 1 }
  }
  if (byte === 0x64) {
    const dict: { [key: string]: BencodeValue } = Object.create(null)
    let pos = offset + 1
    let infoRange: [number, number] | undefined
    while (pos < buf.length && buf[pos] !== 0x65) {
      const kRes = decodeAt(buf, pos, false)
      if (!(kRes.value instanceof Uint8Array)) throw new Error('Dictionary key must be bytes')
      const key = decoder.decode(kRes.value)
      const valStart = kRes.next
      const vRes = decodeAt(buf, valStart, false)
      if (captureTopInfo && key === 'info') infoRange = [valStart, vRes.next]
      dict[key] = vRes.value
      pos = vRes.next
    }
    if (pos >= buf.length) throw new Error('Unterminated bencode dictionary')
    return { value: dict, next: pos + 1, infoRange }
  }
  if (byte >= 0x30 && byte <= 0x39) {
    const colon = buf.indexOf(0x3a, offset)
    if (colon === -1) throw new Error('Missing colon in bencode string')
    const len = Number(decoder.decode(buf.subarray(offset, colon)))
    const start = colon + 1
    const end = start + len
    if (!Number.isFinite(len) || end > buf.length) throw new Error('Truncated bencode string')
    return { value: buf.subarray(start, end), next: end }
  }
  throw new Error(`Invalid bencode byte at offset ${offset}`)
}

function asDict(val: BencodeValue | undefined): { [key: string]: BencodeValue } | null {
  if (val && typeof val === 'object' && !(val instanceof Uint8Array) && !Array.isArray(val)) {
    return val
  }
  return null
}

function asStr(val: BencodeValue | undefined): string | undefined {
  return val instanceof Uint8Array ? decoder.decode(val) : undefined
}

function asNum(val: BencodeValue | undefined): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined
}

export interface BrowserParsedTorrent {
  infoHash: string
  name: string
  files: { path: string; sizeBytes: number; size: string }[]
  sizeBytes: number
  sizeLabel: string
  pieceLength: number
  pieceCount: number
  trackers: string[]
  comment?: string
  createdBy?: string
  isPrivate: boolean
  rawBase64: string
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

export async function parseTorrentFile(arrayBuffer: ArrayBuffer): Promise<BrowserParsedTorrent> {
  const bytes = new Uint8Array(arrayBuffer)
  const { value, infoRange } = decodeAt(bytes, 0, true)
  const root = asDict(value)
  if (!root || !infoRange) {
    throw new Error('Invalid .torrent file: missing info dictionary')
  }
  const info = asDict(root.info)
  if (!info) throw new Error('Invalid .torrent file: info must be a dictionary')

  const rawInfo = bytes.slice(infoRange[0], infoRange[1])
  const digest = await crypto.subtle.digest('SHA-1', rawInfo)
  const infoHash = bytesToHex(new Uint8Array(digest))

  const name = asStr(info['name.utf-8']) || asStr(info.name) || infoHash
  const pieceLength = asNum(info['piece length']) ?? 0
  const piecesBuf = info.pieces instanceof Uint8Array ? info.pieces : null
  const pieceCount = piecesBuf ? Math.floor(piecesBuf.length / 20) : 0

  const files: { path: string; sizeBytes: number; size: string }[] = []
  let sizeBytes = 0
  if (Array.isArray(info.files)) {
    for (const f of info.files) {
      const fd = asDict(f)
      if (!fd) continue
      const len = asNum(fd.length) ?? 0
      const pathArr = Array.isArray(fd['path.utf-8'])
        ? fd['path.utf-8']
        : Array.isArray(fd.path)
          ? fd.path
          : []
      const pathStr = pathArr
        .map((p) => (p instanceof Uint8Array ? decoder.decode(p) : ''))
        .filter(Boolean)
        .join('/')
      sizeBytes += len
      files.push({ path: pathStr || name, sizeBytes: len, size: formatByteSize(len) })
    }
  } else {
    const len = asNum(info.length) ?? 0
    sizeBytes = len
    files.push({ path: name, sizeBytes: len, size: formatByteSize(len) })
  }

  const trackerSet = new Set<string>()
  const addTr = (val: string | undefined) => {
    const t = val?.trim()
    if (t && /^(https?|udp):\/\//i.test(t)) trackerSet.add(t)
  }
  addTr(asStr(root.announce))
  if (Array.isArray(root['announce-list'])) {
    for (const tier of root['announce-list']) {
      if (Array.isArray(tier)) {
        for (const item of tier) addTr(asStr(item))
      } else {
        addTr(asStr(tier))
      }
    }
  }

  return {
    infoHash,
    name,
    files,
    sizeBytes,
    sizeLabel: formatByteSize(sizeBytes),
    pieceLength,
    pieceCount,
    trackers: Array.from(trackerSet),
    comment: asStr(root.comment),
    createdBy: asStr(root['created by']),
    isPrivate: asNum(info.private) === 1,
    rawBase64: uint8ToBase64(bytes),
  }
}

function choosePieceLength(totalBytes: number): number {
  const KiB = 1024
  const MiB = 1024 * 1024
  if (totalBytes <= 4 * MiB) return 16 * KiB
  if (totalBytes <= 16 * MiB) return 32 * KiB
  if (totalBytes <= 64 * MiB) return 64 * KiB
  if (totalBytes <= 256 * MiB) return 256 * KiB
  if (totalBytes <= 1024 * MiB) return 512 * KiB
  return 1 * MiB
}

export async function createTorrentFromFiles(
  files: File[],
  options: {
    name?: string
    trackers: string[]
    comment?: string
    onProgress?: (pct: number) => void
  },
): Promise<{ torrentBytes: Uint8Array; parsed: BrowserParsedTorrent }> {
  if (files.length === 0) throw new Error('Select at least one file to create a torrent')
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0)
  if (totalBytes === 0) throw new Error('Selected files are empty')

  const pieceLength = choosePieceLength(totalBytes)
  const pieceHashes: Uint8Array[] = []
  let pending = new Uint8Array(0)
  let processed = 0

  const flushPiece = async (piece: Uint8Array) => {
    const hash = await crypto.subtle.digest('SHA-1', piece.slice().buffer as ArrayBuffer)
    pieceHashes.push(new Uint8Array(hash))
  }

  for (const file of files) {
    const reader = file.stream().getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value || value.length === 0) continue

      const merged = pending.length === 0 ? value : concatBytes([pending, value])
      let offset = 0
      while (offset + pieceLength <= merged.length) {
        await flushPiece(merged.subarray(offset, offset + pieceLength))
        offset += pieceLength
      }
      pending = merged.slice(offset)
      processed += value.length
      options.onProgress?.(Math.min(99, Math.round((processed / totalBytes) * 100)))
    }
  }

  if (pending.length > 0) {
    await flushPiece(pending)
  }

  const pieces = concatBytes(pieceHashes)
  const rootName =
    options.name?.trim() ||
    (files.length === 1 ? files[0].name : `${files[0].name.replace(/\.[^.]+$/, '')}-bundle`)

  const infoDict: { [key: string]: BencodeValue } = {
    name: encoder.encode(rootName),
    'piece length': pieceLength,
    pieces,
  }

  if (files.length === 1) {
    infoDict.length = files[0].size
  } else {
    infoDict.files = files.map((f) => {
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name
      const parts = rel.split('/').filter(Boolean)
      return {
        length: f.size,
        path: (parts.length > 0 ? parts : [f.name]).map((p) => encoder.encode(p)),
      }
    })
  }

  const trackers = options.trackers.filter((t) => /^(https?|udp):\/\//i.test(t.trim()))
  const rootDict: { [key: string]: BencodeValue } = {
    'created by': encoder.encode('SeedVault Browser Torrent Creator'),
    'creation date': Math.floor(Date.now() / 1000),
    info: infoDict,
  }
  if (trackers.length > 0) {
    rootDict.announce = encoder.encode(trackers[0])
    rootDict['announce-list'] = trackers.map((t) => [encoder.encode(t)])
  }
  if (options.comment?.trim()) {
    rootDict.comment = encoder.encode(options.comment.trim())
  }

  const torrentBytes = bencodeBytes(rootDict)
  const parsed = await parseTorrentFile(torrentBytes.slice().buffer as ArrayBuffer)
  options.onProgress?.(100)
  return { torrentBytes, parsed }
}

function base32ToHex(base32: string): string | null {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const clean = base32.toUpperCase().replace(/=+$/, '')
  let bits = ''
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch)
    if (idx === -1) return null
    bits += idx.toString(2).padStart(5, '0')
  }
  const bytes: number[] = []
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2))
  }
  if (bytes.length !== 20) return null
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function parseMagnetUriClient(uri: string): {
  infoHash: string
  name?: string
  trackers: string[]
  exactLength?: number
} {
  const trimmed = uri.trim()
  if (!trimmed.toLowerCase().startsWith('magnet:?')) {
    throw new Error('Magnet URI must start with magnet:?')
  }
  const params = new URLSearchParams(trimmed.slice('magnet:?'.length))
  let infoHash: string | null = null
  for (const xt of params.getAll('xt')) {
    const match = xt.match(/^urn:btih:([a-fA-F0-9]{40}|[A-Za-z2-7]{32})$/i)
    if (!match) continue
    const raw = match[1]
    if (raw.length === 40) {
      infoHash = raw.toLowerCase()
      break
    }
    const hex = base32ToHex(raw)
    if (hex) {
      infoHash = hex
      break
    }
  }
  if (!infoHash) {
    throw new Error('Missing valid SHA-1 infohash (urn:btih:...)')
  }
  const trackers = Array.from(
    new Set(
      params
        .getAll('tr')
        .map((t) => t.trim())
        .filter((t) => /^(https?|udp):\/\//i.test(t)),
    ),
  )
  const xl = params.get('xl')
  return {
    infoHash,
    name: params.get('dn')?.trim() || undefined,
    trackers,
    exactLength: xl && /^\d+$/.test(xl) ? Number(xl) : undefined,
  }
}
