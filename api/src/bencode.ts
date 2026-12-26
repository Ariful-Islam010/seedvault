import * as crypto from 'node:crypto'

export type BencodeValue =
  | number
  | Buffer
  | BencodeValue[]
  | { [key: string]: BencodeValue }

interface DecodeResult {
  value: BencodeValue
  next: number
  infoRange?: [number, number]
}

const ASCII_ZERO = 0x30
const ASCII_NINE = 0x39
const ASCII_COLON = 0x3a
const ASCII_D = 0x64
const ASCII_E = 0x65
const ASCII_I = 0x69
const ASCII_L = 0x6c

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const val = bytes / Math.pow(1024, idx)
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(2)} ${units[idx]}`
}

export function bencode(value: BencodeValue): Buffer {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Cannot bencode non-finite number')
    return Buffer.from(`i${Math.trunc(value)}e`, 'ascii')
  }
  if (Buffer.isBuffer(value)) {
    return Buffer.concat([Buffer.from(`${value.length}:`, 'ascii'), value])
  }
  if (Array.isArray(value)) {
    const parts: Buffer[] = [Buffer.from('l', 'ascii')]
    for (const item of value) parts.push(bencode(item))
    parts.push(Buffer.from('e', 'ascii'))
    return Buffer.concat(parts)
  }
  if (typeof value === 'object' && value !== null) {
    const parts: Buffer[] = [Buffer.from('d', 'ascii')]
    const keys = Object.keys(value).sort((a, b) =>
      Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8')),
    )
    for (const k of keys) {
      const kb = Buffer.from(k, 'utf8')
      parts.push(Buffer.from(`${kb.length}:`, 'ascii'), kb, bencode(value[k]))
    }
    parts.push(Buffer.from('e', 'ascii'))
    return Buffer.concat(parts)
  }
  throw new Error('Unsupported bencode value type')
}

function decodeAt(buf: Buffer, offset: number, captureTopInfo = false): DecodeResult {
  if (offset >= buf.length) throw new Error('Unexpected end of bencode data')
  const byte = buf[offset]

  if (byte === ASCII_I) {
    const end = buf.indexOf(ASCII_E, offset + 1)
    if (end === -1) throw new Error('Unterminated bencode integer')
    const numStr = buf.subarray(offset + 1, end).toString('ascii')
    if (!/^-?(?:0|[1-9][0-9]*)$/.test(numStr)) {
      throw new Error(`Invalid bencode integer: ${numStr}`)
    }
    return { value: Number(numStr), next: end + 1 }
  }

  if (byte === ASCII_L) {
    const list: BencodeValue[] = []
    let pos = offset + 1
    while (pos < buf.length && buf[pos] !== ASCII_E) {
      const item = decodeAt(buf, pos, false)
      list.push(item.value)
      pos = item.next
    }
    if (pos >= buf.length) throw new Error('Unterminated bencode list')
    return { value: list, next: pos + 1 }
  }

  if (byte === ASCII_D) {
    const dict: { [key: string]: BencodeValue } = Object.create(null)
    let pos = offset + 1
    let infoRange: [number, number] | undefined
    while (pos < buf.length && buf[pos] !== ASCII_E) {
      const keyRes = decodeAt(buf, pos, false)
      if (!Buffer.isBuffer(keyRes.value)) {
        throw new Error('Dictionary key must be a byte string')
      }
      const key = keyRes.value.toString('utf8')
      const valStart = keyRes.next
      const valRes = decodeAt(buf, valStart, false)
      if (captureTopInfo && key === 'info') {
        infoRange = [valStart, valRes.next]
      }
      dict[key] = valRes.value
      pos = valRes.next
    }
    if (pos >= buf.length) throw new Error('Unterminated bencode dictionary')
    return { value: dict, next: pos + 1, infoRange }
  }

  if (byte >= ASCII_ZERO && byte <= ASCII_NINE) {
    const colon = buf.indexOf(ASCII_COLON, offset)
    if (colon === -1) throw new Error('Missing colon in bencode byte string')
    const lenStr = buf.subarray(offset, colon).toString('ascii')
    if (!/^(?:0|[1-9][0-9]*)$/.test(lenStr)) {
      throw new Error(`Invalid bencode string length: ${lenStr}`)
    }
    const len = Number(lenStr)
    const start = colon + 1
    const end = start + len
    if (end > buf.length) throw new Error('Truncated bencode byte string')
    return { value: buf.subarray(start, end), next: end }
  }

  throw new Error(`Invalid bencode prefix byte 0x${byte.toString(16)} at offset ${offset}`)
}

export function bdecode(buffer: Buffer): { value: BencodeValue; infoRange?: [number, number] } {
  const res = decodeAt(buffer, 0, true)
  return { value: res.value, infoRange: res.infoRange }
}

function asDict(val: BencodeValue | undefined): { [key: string]: BencodeValue } | null {
  if (val && typeof val === 'object' && !Buffer.isBuffer(val) && !Array.isArray(val)) {
    return val
  }
  return null
}

function asString(val: BencodeValue | undefined): string | undefined {
  if (Buffer.isBuffer(val)) return val.toString('utf8')
  return undefined
}

function asNumber(val: BencodeValue | undefined): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined
}

export interface ParsedTorrent {
  infoHash: string
  name: string
  files: { path: string; sizeBytes: number; size: string }[]
  sizeBytes: number
  sizeLabel: string
  pieceLength: number
  pieceCount: number
  trackers: string[]
  createdBy?: string
  creationDateIso?: string
  comment?: string
  isPrivate: boolean
}

export function parseTorrentBuffer(buffer: Buffer): ParsedTorrent {
  if (!Buffer.isBuffer(buffer) || buffer.length < 10) {
    throw new Error('File is too small to be a valid .torrent file')
  }
  const { value, infoRange } = bdecode(buffer)
  const root = asDict(value)
  if (!root || !infoRange) {
    throw new Error('Invalid .torrent file: missing root dictionary or info section')
  }

  const info = asDict(root.info)
  if (!info) throw new Error('Invalid .torrent file: info must be a dictionary')

  const rawInfoSlice = buffer.subarray(infoRange[0], infoRange[1])
  const infoHash = crypto.createHash('sha1').update(rawInfoSlice).digest('hex').toLowerCase()

  const name =
    asString(info['name.utf-8']) ||
    asString(info.name) ||
    infoHash

  const pieceLength = asNumber(info['piece length']) ?? 0
  const piecesBuf = Buffer.isBuffer(info.pieces) ? info.pieces : null
  const pieceCount = piecesBuf ? Math.floor(piecesBuf.length / 20) : 0

  const files: { path: string; sizeBytes: number; size: string }[] = []
  let totalBytes = 0

  if (Array.isArray(info.files)) {
    for (const entry of info.files) {
      const fd = asDict(entry)
      if (!fd) continue
      const length = asNumber(fd.length) ?? 0
      const pathArr = Array.isArray(fd['path.utf-8'])
        ? fd['path.utf-8']
        : Array.isArray(fd.path)
          ? fd.path
          : []
      const parts = pathArr.map((p) => (Buffer.isBuffer(p) ? p.toString('utf8') : '')).filter(Boolean)
      const filePath = parts.join('/') || name
      totalBytes += length
      files.push({ path: filePath, sizeBytes: length, size: formatBytes(length) })
    }
  } else {
    const length = asNumber(info.length) ?? 0
    totalBytes = length
    files.push({ path: name, sizeBytes: length, size: formatBytes(length) })
  }

  const trackerSet = new Set<string>()
  const addTracker = (val: string | undefined) => {
    const trimmed = val?.trim()
    if (!trimmed) return
    if (/^(https?|udp):\/\//i.test(trimmed)) trackerSet.add(trimmed)
  }

  addTracker(asString(root.announce))
  if (Array.isArray(root['announce-list'])) {
    for (const tier of root['announce-list']) {
      if (Array.isArray(tier)) {
        for (const item of tier) addTracker(asString(item))
      } else {
        addTracker(asString(tier))
      }
    }
  }

  const creationDate = asNumber(root['creation date'])
  const creationDateIso =
    creationDate && creationDate > 0 ? new Date(creationDate * 1000).toISOString() : undefined

  return {
    infoHash,
    name,
    files,
    sizeBytes: totalBytes,
    sizeLabel: formatBytes(totalBytes),
    pieceLength,
    pieceCount,
    trackers: Array.from(trackerSet),
    createdBy: asString(root['created by']),
    creationDateIso,
    comment: asString(root.comment),
    isPrivate: asNumber(info.private) === 1,
  }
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
  return Buffer.from(bytes).toString('hex').toLowerCase()
}

export interface ParsedMagnet {
  infoHash: string
  name?: string
  trackers: string[]
  exactLength?: number
}

export function parseMagnetUri(uri: string): ParsedMagnet {
  const trimmed = uri.trim()
  if (!trimmed.toLowerCase().startsWith('magnet:?')) {
    throw new Error('Magnet URI must start with magnet:?')
  }
  const query = trimmed.slice('magnet:?'.length)
  const params = new URLSearchParams(query)

  let infoHash: string | null = null
  for (const xt of params.getAll('xt')) {
    const match = xt.match(/^urn:btih:([a-fA-F0-9]{40}|[A-Za-z2-7]{32})$/i)
    if (!match) continue
    const raw = match[1]
    if (raw.length === 40) {
      infoHash = raw.toLowerCase()
      break
    }
    const decoded = base32ToHex(raw)
    if (decoded) {
      infoHash = decoded
      break
    }
  }

  if (!infoHash) {
    throw new Error('Magnet URI is missing a valid SHA-1 infohash (urn:btih:...)')
  }

  const trackerSet = new Set<string>()
  for (const tr of params.getAll('tr')) {
    const t = tr.trim()
    if (/^(https?|udp):\/\//i.test(t)) trackerSet.add(t)
  }

  const xlRaw = params.get('xl')
  const exactLength = xlRaw && /^\d+$/.test(xlRaw) ? Number(xlRaw) : undefined

  return {
    infoHash,
    name: params.get('dn')?.trim() || undefined,
    trackers: Array.from(trackerSet),
    exactLength,
  }
}

export function buildMagnetUri(infoHash: string, title: string, trackers: string[]): string {
  const params = new URLSearchParams()
  params.set('dn', title)
  for (const tr of trackers.slice(0, 8)) {
    params.append('tr', tr)
  }
  return `magnet:?xt=urn:btih:${infoHash.toLowerCase()}&${params.toString()}`
}
