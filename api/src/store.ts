import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { CosmosClient, type Container } from '@azure/cosmos'
import { Pool } from 'pg'
import {
  buildMagnetUri,
  formatBytes,
  parseMagnetUri,
  parseTorrentBuffer,
} from './bencode'
import { scrapeTrackers, type ScrapeResult } from './scraper'
import { PUBLIC_TRACKERS, REAL_SEED_TORRENTS } from './seed'
import type {
  CreateRequestInput,
  CreateTorrentInput,
  HealthResponse,
  StorageBackend,
  TorrentComment,
  TorrentEntry,
  TorrentRequest,
} from './types'

const MAX_TORRENT_BYTES = 1_200_000 // ~1.2 MB max binary .torrent (fits comfortably under Cosmos DB 2 MB item limit)

interface StoredTorrent extends TorrentEntry {
  deleteTokenHash?: string
}

interface LocalDatabase {
  torrents: StoredTorrent[]
  torrentFiles: Record<string, string>
  requests: TorrentRequest[]
}

const DB_DIR = path.resolve(__dirname, '..', '.data')
const DB_FILE = path.join(DB_DIR, 'db.json')

let activeBackend: StorageBackend | null = null
let cosmosContainer: Container | null = null
let cosmosReadyPromise: Promise<Container> | null = null
let pgPool: Pool | null = null
let pgReadyPromise: Promise<void> | null = null
let memoryDb: LocalDatabase | null = null

export class DuplicateTorrentError extends Error {
  constructor(public readonly existingId: string) {
    super('A torrent with this exact SHA-1 infohash already exists in the catalog')
    this.name = 'DuplicateTorrentError'
  }
}

export class UnauthorizedDeleteError extends Error {
  constructor() {
    super('Invalid or missing delete token')
    this.name = 'UnauthorizedDeleteError'
  }
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

function stripPrivate(item: StoredTorrent): TorrentEntry {
  const { deleteTokenHash: _drop, ...pub } = item
  return pub
}

function slugifyId(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  const suffix = crypto.randomBytes(3).toString('hex')
  return `${slug || 'torrent'}-${suffix}`
}

function cloneSeed(): LocalDatabase {
  const torrents: StoredTorrent[] = []
  const torrentFiles: Record<string, string> = {}
  for (const item of REAL_SEED_TORRENTS) {
    const { torrentBase64, ...meta } = item
    torrents.push(JSON.parse(JSON.stringify(meta)) as StoredTorrent)
    if (torrentBase64) torrentFiles[item.id] = torrentBase64
  }
  return { torrents, torrentFiles, requests: [] }
}

function resolveBackend(): StorageBackend {
  if (activeBackend) return activeBackend
  if (process.env.COSMOS_ENDPOINT?.trim() && process.env.COSMOS_KEY?.trim()) {
    activeBackend = 'cosmos'
    return activeBackend
  }
  if (process.env.DATABASE_URL?.trim()) {
    activeBackend = 'postgres'
    return activeBackend
  }
  try {
    fs.mkdirSync(DB_DIR, { recursive: true })
    if (!fs.existsSync(DB_FILE)) {
      fs.writeFileSync(DB_FILE, JSON.stringify(cloneSeed(), null, 2), 'utf8')
    } else {
      fs.accessSync(DB_FILE, fs.constants.R_OK | fs.constants.W_OK)
    }
    activeBackend = 'file'
    return activeBackend
  } catch {
    if (!memoryDb) memoryDb = cloneSeed()
    activeBackend = 'memory'
    return activeBackend
  }
}

async function getCosmosContainer(): Promise<Container> {
  if (cosmosContainer) return cosmosContainer
  if (!cosmosReadyPromise) {
    cosmosReadyPromise = (async () => {
      const endpoint = process.env.COSMOS_ENDPOINT!.trim()
      const key = process.env.COSMOS_KEY!.trim()
      const dbId = process.env.COSMOS_DATABASE?.trim() || 'seedvault'
      const containerId = process.env.COSMOS_CONTAINER?.trim() || 'items'

      const client = new CosmosClient({ endpoint, key })
      const { database } = await client.databases.createIfNotExists({ id: dbId })
      const { container } = await database.containers.createIfNotExists({
        id: containerId,
        partitionKey: { paths: ['/pk'] },
      })

      // Seed real official torrents only if catalog is empty
      const { resources } = await container.items
        .query<number>({
          query: 'SELECT VALUE COUNT(1) FROM c WHERE c.pk = "torrent"',
        })
        .fetchAll()
      const existingCount = resources[0] ?? 0
      if (existingCount === 0) {
        for (const item of REAL_SEED_TORRENTS) {
          const { torrentBase64, ...meta } = item
          await container.items.upsert({ ...meta, pk: 'torrent' })
          if (torrentBase64) {
            await container.items.upsert({
              id: `file:${item.id}`,
              pk: 'torrent_file',
              torrentId: item.id,
              data: torrentBase64,
            })
          }
        }
      }

      cosmosContainer = container
      return container
    })().catch((err) => {
      cosmosReadyPromise = null
      throw err
    })
  }
  return cosmosReadyPromise
}

function getPgPool(): Pool {
  if (!pgPool) {
    const cs = process.env.DATABASE_URL!.trim()
    pgPool = new Pool({
      connectionString: cs,
      ssl: /localhost|127\.0\.0\.1|::1/i.test(cs) ? undefined : { rejectUnauthorized: false },
      max: 5,
    })
  }
  return pgPool
}

async function ensurePgReady(): Promise<void> {
  if (!pgReadyPromise) {
    pgReadyPromise = (async () => {
      const db = getPgPool()
      await db.query(`
        CREATE TABLE IF NOT EXISTS sv2_torrents (
          id TEXT PRIMARY KEY,
          info_hash TEXT UNIQUE NOT NULL,
          payload JSONB NOT NULL,
          uploaded_iso TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sv2_files (
          torrent_id TEXT PRIMARY KEY REFERENCES sv2_torrents(id) ON DELETE CASCADE,
          data_base64 TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sv2_requests (
          id TEXT PRIMARY KEY,
          payload JSONB NOT NULL,
          created_iso TEXT NOT NULL
        );
      `)
      const cnt = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM sv2_torrents')
      if (parseInt(cnt.rows[0]?.count ?? '0', 10) === 0) {
        for (const item of REAL_SEED_TORRENTS) {
          const { torrentBase64, ...meta } = item
          await db.query(
            'INSERT INTO sv2_torrents (id, info_hash, payload, uploaded_iso) VALUES ($1, $2, $3::jsonb, $4) ON CONFLICT DO NOTHING',
            [item.id, item.infoHash, JSON.stringify(meta), item.uploadedIso],
          )
          if (torrentBase64) {
            await db.query(
              'INSERT INTO sv2_files (torrent_id, data_base64) VALUES ($1, $2) ON CONFLICT DO NOTHING',
              [item.id, torrentBase64],
            )
          }
        }
      }
    })().catch((err) => {
      pgReadyPromise = null
      throw err
    })
  }
  return pgReadyPromise
}

function readLocalDb(): LocalDatabase {
  const mode = resolveBackend()
  if (mode === 'file') {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8')
      const parsed = JSON.parse(raw) as LocalDatabase
      if (Array.isArray(parsed.torrents) && parsed.torrentFiles && Array.isArray(parsed.requests)) {
        return parsed
      }
    } catch {
      // reseed
    }
    const fresh = cloneSeed()
    writeLocalDb(fresh)
    return fresh
  }
  if (!memoryDb) memoryDb = cloneSeed()
  return memoryDb
}

function writeLocalDb(data: LocalDatabase): void {
  const mode = resolveBackend()
  if (mode === 'file') {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8')
      return
    } catch {
      activeBackend = 'memory'
    }
  }
  memoryDb = data
}

export async function getHealth(): Promise<HealthResponse> {
  const mode = resolveBackend()
  if (mode === 'cosmos') {
    const c = await getCosmosContainer()
    const [tRes, rRes, dRes] = await Promise.all([
      c.items.query<number>({ query: 'SELECT VALUE COUNT(1) FROM c WHERE c.pk = "torrent"' }).fetchAll(),
      c.items.query<number>({ query: 'SELECT VALUE COUNT(1) FROM c WHERE c.pk = "request"' }).fetchAll(),
      c.items.query<number>({ query: 'SELECT VALUE SUM(c.downloads) FROM c WHERE c.pk = "torrent"' }).fetchAll(),
    ])
    return {
      ok: true,
      service: 'seedvault-api',
      storage: 'cosmos',
      torrentCount: tRes.resources[0] ?? 0,
      requestCount: rRes.resources[0] ?? 0,
      totalDownloads: dRes.resources[0] ?? 0,
      timestamp: new Date().toISOString(),
    }
  }
  if (mode === 'postgres') {
    await ensurePgReady()
    const db = getPgPool()
    const [tRes, rRes] = await Promise.all([
      db.query<{ count: string; downloads: string }>(
        `SELECT COUNT(*)::text AS count, COALESCE(SUM((payload->>'downloads')::int), 0)::text AS downloads FROM sv2_torrents`,
      ),
      db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM sv2_requests'),
    ])
    return {
      ok: true,
      service: 'seedvault-api',
      storage: 'postgres',
      torrentCount: parseInt(tRes.rows[0]?.count ?? '0', 10),
      requestCount: parseInt(rRes.rows[0]?.count ?? '0', 10),
      totalDownloads: parseInt(tRes.rows[0]?.downloads ?? '0', 10),
      timestamp: new Date().toISOString(),
    }
  }
  const db = readLocalDb()
  return {
    ok: true,
    service: 'seedvault-api',
    storage: mode,
    torrentCount: db.torrents.length,
    requestCount: db.requests.length,
    totalDownloads: db.torrents.reduce((s, t) => s + (t.downloads ?? 0), 0),
    timestamp: new Date().toISOString(),
  }
}

export async function listTorrents(): Promise<TorrentEntry[]> {
  const mode = resolveBackend()
  if (mode === 'cosmos') {
    const c = await getCosmosContainer()
    const { resources } = await c.items
      .query<StoredTorrent & { pk: string }>({
        query: 'SELECT * FROM c WHERE c.pk = "torrent" ORDER BY c.uploadedIso DESC',
      })
      .fetchAll()
    return resources.map(({ pk: _pk, ...rest }) => stripPrivate(rest as StoredTorrent))
  }
  if (mode === 'postgres') {
    await ensurePgReady()
    const res = await getPgPool().query<{ payload: StoredTorrent }>(
      'SELECT payload FROM sv2_torrents ORDER BY uploaded_iso DESC',
    )
    return res.rows.map((r) => stripPrivate(r.payload))
  }
  const db = readLocalDb()
  return [...db.torrents]
    .sort((a, b) => b.uploadedIso.localeCompare(a.uploadedIso))
    .map(stripPrivate)
}

async function getStoredTorrent(id: string): Promise<StoredTorrent | null> {
  const mode = resolveBackend()
  if (mode === 'cosmos') {
    const c = await getCosmosContainer()
    try {
      const { resource } = await c.item(id, 'torrent').read<StoredTorrent & { pk: string }>()
      if (!resource) return null
      const { pk: _pk, ...rest } = resource
      return rest as StoredTorrent
    } catch {
      return null
    }
  }
  if (mode === 'postgres') {
    await ensurePgReady()
    const res = await getPgPool().query<{ payload: StoredTorrent }>(
      'SELECT payload FROM sv2_torrents WHERE id = $1',
      [id],
    )
    return res.rows[0]?.payload ?? null
  }
  return readLocalDb().torrents.find((t) => t.id === id) ?? null
}

async function saveStoredTorrent(item: StoredTorrent, torrentBase64?: string): Promise<void> {
  const mode = resolveBackend()
  if (mode === 'cosmos') {
    const c = await getCosmosContainer()
    await c.items.upsert({ ...item, pk: 'torrent' })
    if (torrentBase64) {
      await c.items.upsert({
        id: `file:${item.id}`,
        pk: 'torrent_file',
        torrentId: item.id,
        data: torrentBase64,
      })
    }
    return
  }
  if (mode === 'postgres') {
    await ensurePgReady()
    const db = getPgPool()
    await db.query(
      `INSERT INTO sv2_torrents (id, info_hash, payload, uploaded_iso)
       VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload`,
      [item.id, item.infoHash, JSON.stringify(item), item.uploadedIso],
    )
    if (torrentBase64) {
      await db.query(
        `INSERT INTO sv2_files (torrent_id, data_base64)
         VALUES ($1, $2)
         ON CONFLICT (torrent_id) DO UPDATE SET data_base64 = EXCLUDED.data_base64`,
        [item.id, torrentBase64],
      )
    }
    return
  }
  const db = readLocalDb()
  const idx = db.torrents.findIndex((t) => t.id === item.id)
  if (idx === -1) db.torrents.unshift(item)
  else db.torrents[idx] = item
  if (torrentBase64) db.torrentFiles[item.id] = torrentBase64
  writeLocalDb(db)
}

async function findByInfoHash(infoHash: string): Promise<StoredTorrent | null> {
  const target = infoHash.toLowerCase()
  const mode = resolveBackend()
  if (mode === 'cosmos') {
    const c = await getCosmosContainer()
    const { resources } = await c.items
      .query<StoredTorrent & { pk: string }>({
        query: 'SELECT * FROM c WHERE c.pk = "torrent" AND c.infoHash = @hash',
        parameters: [{ name: '@hash', value: target }],
      })
      .fetchAll()
    return resources[0] ?? null
  }
  if (mode === 'postgres') {
    await ensurePgReady()
    const res = await getPgPool().query<{ payload: StoredTorrent }>(
      'SELECT payload FROM sv2_torrents WHERE info_hash = $1',
      [target],
    )
    return res.rows[0]?.payload ?? null
  }
  return readLocalDb().torrents.find((t) => t.infoHash.toLowerCase() === target) ?? null
}

export async function getTorrent(id: string): Promise<TorrentEntry | null> {
  const item = await getStoredTorrent(id)
  return item ? stripPrivate(item) : null
}

export async function getTorrentBinary(
  id: string,
): Promise<{ torrent: TorrentEntry; buffer: Buffer | null } | null> {
  const item = await getStoredTorrent(id)
  if (!item) return null
  const mode = resolveBackend()
  let b64: string | null = null

  if (mode === 'cosmos') {
    const c = await getCosmosContainer()
    try {
      const { resource } = await c.item(`file:${id}`, 'torrent_file').read<{ data?: string }>()
      b64 = resource?.data ?? null
    } catch {
      b64 = null
    }
  } else if (mode === 'postgres') {
    await ensurePgReady()
    const res = await getPgPool().query<{ data_base64: string }>(
      'SELECT data_base64 FROM sv2_files WHERE torrent_id = $1',
      [id],
    )
    b64 = res.rows[0]?.data_base64 ?? null
  } else {
    b64 = readLocalDb().torrentFiles[id] ?? null
  }

  return {
    torrent: stripPrivate(item),
    buffer: b64 ? Buffer.from(b64, 'base64') : null,
  }
}

export async function incrementDownload(id: string): Promise<TorrentEntry | null> {
  const item = await getStoredTorrent(id)
  if (!item) return null
  item.downloads = (item.downloads ?? 0) + 1
  await saveStoredTorrent(item)
  return stripPrivate(item)
}

export async function createRealTorrent(
  input: CreateTorrentInput,
): Promise<{ torrent: TorrentEntry; deleteToken: string }> {
  let infoHash = ''
  let title = input.title?.trim() || ''
  let sizeBytes = 0
  let sizeLabel = ''
  let files: TorrentEntry['files'] = []
  let trackers: string[] = []
  let pieceLength: number | undefined
  let pieceCount: number | undefined
  let hasTorrentFile = false
  let torrentBase64: string | undefined
  let sourceType: TorrentEntry['sourceType'] = 'magnet'

  if (input.torrentBase64 && input.torrentBase64.trim()) {
    const cleanB64 = input.torrentBase64.replace(/^data:[^;]+;base64,/, '').trim()
    const buf = Buffer.from(cleanB64, 'base64')
    if (buf.length > MAX_TORRENT_BYTES) {
      throw new Error('.torrent file exceeds the 1.2 MB limit')
    }
    const parsed = parseTorrentBuffer(buf)
    infoHash = parsed.infoHash
    if (!title) title = parsed.name
    sizeBytes = parsed.sizeBytes
    sizeLabel = parsed.sizeLabel
    files = parsed.files.slice(0, 60)
    trackers = parsed.trackers.length > 0 ? parsed.trackers : PUBLIC_TRACKERS
    pieceLength = parsed.pieceLength
    pieceCount = parsed.pieceCount
    hasTorrentFile = true
    torrentBase64 = buf.toString('base64')
    sourceType = input.sourceType === 'created' ? 'created' : 'uploaded'
  } else if (input.magnetUri && input.magnetUri.trim()) {
    const parsed = parseMagnetUri(input.magnetUri)
    infoHash = parsed.infoHash
    if (!title) title = parsed.name || infoHash
    trackers = parsed.trackers.length > 0 ? parsed.trackers : PUBLIC_TRACKERS
    sizeBytes =
      typeof input.sizeBytes === 'number' && input.sizeBytes > 0
        ? input.sizeBytes
        : parsed.exactLength ?? 0
    sizeLabel = input.sizeLabel?.trim() || (sizeBytes > 0 ? formatBytes(sizeBytes) : 'Unknown')
    files = [{ path: title, sizeBytes: sizeBytes || undefined, size: sizeLabel }]
    sourceType = 'magnet'
  } else {
    throw new Error('Provide either a real .torrent file or a valid magnet:? URI')
  }

  const existing = await findByInfoHash(infoHash)
  if (existing) {
    throw new DuplicateTorrentError(existing.id)
  }

  // Run live tracker scrape on publish (non-fatal if unreachable)
  let scrape: ScrapeResult = {
    seeders: null,
    leechers: null,
    completed: null,
    scrapedAtIso: new Date().toISOString(),
    trackerStatuses: [],
  }
  try {
    scrape = await scrapeTrackers(infoHash, trackers)
  } catch {
    // keep null counts
  }

  const deleteToken = crypto.randomBytes(24).toString('hex')
  const id = slugifyId(title)
  const record: StoredTorrent = {
    id,
    title,
    category: input.category,
    subtags:
      input.subtags && input.subtags.length > 0
        ? input.subtags.map((s) => s.trim()).filter(Boolean).slice(0, 4)
        : [sourceType === 'magnet' ? 'Magnet' : '.torrent'],
    verified: false,
    sizeBytes,
    sizeLabel,
    pieceLength,
    pieceCount,
    hasTorrentFile,
    sourceType,
    seeders: scrape.seeders,
    leechers: scrape.leechers,
    completed: scrape.completed,
    downloads: 0,
    lastScrapedIso: scrape.trackerStatuses.length > 0 ? scrape.scrapedAtIso : undefined,
    trackerStatuses: scrape.trackerStatuses,
    uploadedIso: new Date().toISOString(),
    uploader: input.uploader?.trim() || 'anonymous',
    infoHash,
    magnetUri: buildMagnetUri(infoHash, title, trackers),
    license: input.license?.trim() || 'Unspecified',
    description: input.description.trim(),
    files,
    trackers,
    comments: [],
    deleteTokenHash: hashToken(deleteToken),
  }

  await saveStoredTorrent(record, torrentBase64)
  return { torrent: stripPrivate(record), deleteToken }
}

export async function scrapeAndUpdateTorrent(id: string): Promise<TorrentEntry | null> {
  const item = await getStoredTorrent(id)
  if (!item) return null
  const result = await scrapeTrackers(item.infoHash, item.trackers)
  // Update counts when at least one tracker responded; preserve last statuses always
  if (result.seeders !== null) item.seeders = result.seeders
  if (result.leechers !== null) item.leechers = result.leechers
  if (result.completed !== null) item.completed = result.completed
  item.lastScrapedIso = result.scrapedAtIso
  item.trackerStatuses = result.trackerStatuses
  await saveStoredTorrent(item)
  return stripPrivate(item)
}

export async function deleteTorrent(id: string, deleteToken: string): Promise<boolean> {
  const item = await getStoredTorrent(id)
  if (!item) return false
  if (!item.deleteTokenHash || !deleteToken) {
    throw new UnauthorizedDeleteError()
  }
  const provided = Buffer.from(hashToken(deleteToken), 'hex')
  const stored = Buffer.from(item.deleteTokenHash, 'hex')
  if (provided.length !== stored.length || !crypto.timingSafeEqual(provided, stored)) {
    throw new UnauthorizedDeleteError()
  }

  const mode = resolveBackend()
  if (mode === 'cosmos') {
    const c = await getCosmosContainer()
    await c.item(id, 'torrent').delete()
    try {
      await c.item(`file:${id}`, 'torrent_file').delete()
    } catch {
      // may not have stored binary
    }
    return true
  }
  if (mode === 'postgres') {
    await ensurePgReady()
    await getPgPool().query('DELETE FROM sv2_torrents WHERE id = $1', [id])
    return true
  }
  const db = readLocalDb()
  db.torrents = db.torrents.filter((t) => t.id !== id)
  delete db.torrentFiles[id]
  writeLocalDb(db)
  return true
}

export async function addComment(
  torrentId: string,
  author: string,
  body: string,
): Promise<TorrentComment | null> {
  const item = await getStoredTorrent(torrentId)
  if (!item) return null
  const comment: TorrentComment = {
    id: `c-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    author: author.trim() || 'anonymous',
    postedAtIso: new Date().toISOString(),
    body: body.trim(),
  }
  item.comments.push(comment)
  await saveStoredTorrent(item)
  return comment
}

export async function listRequests(): Promise<TorrentRequest[]> {
  const mode = resolveBackend()
  if (mode === 'cosmos') {
    const c = await getCosmosContainer()
    const { resources } = await c.items
      .query<TorrentRequest & { pk: string }>({
        query: 'SELECT * FROM c WHERE c.pk = "request" ORDER BY c.requestedAtIso DESC',
      })
      .fetchAll()
    return resources.map(({ pk: _pk, ...r }) => r as TorrentRequest)
  }
  if (mode === 'postgres') {
    await ensurePgReady()
    const res = await getPgPool().query<{ payload: TorrentRequest }>(
      'SELECT payload FROM sv2_requests ORDER BY created_iso DESC',
    )
    return res.rows.map((r) => r.payload)
  }
  return [...readLocalDb().requests].sort((a, b) =>
    b.requestedAtIso.localeCompare(a.requestedAtIso),
  )
}

export async function createRequest(input: CreateRequestInput): Promise<TorrentRequest> {
  const req: TorrentRequest = {
    id: `req-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    title: input.title.trim(),
    category: input.category,
    requestedBy: input.requestedBy?.trim() || 'anonymous',
    requestedAtIso: new Date().toISOString(),
    notes: input.notes?.trim() || '',
    votes: 1,
    status: 'Open',
  }
  const mode = resolveBackend()
  if (mode === 'cosmos') {
    const c = await getCosmosContainer()
    await c.items.upsert({ ...req, pk: 'request' })
    return req
  }
  if (mode === 'postgres') {
    await ensurePgReady()
    await getPgPool().query(
      'INSERT INTO sv2_requests (id, payload, created_iso) VALUES ($1, $2::jsonb, $3)',
      [req.id, JSON.stringify(req), req.requestedAtIso],
    )
    return req
  }
  const db = readLocalDb()
  db.requests.unshift(req)
  writeLocalDb(db)
  return req
}

export async function toggleRequestVote(
  id: string,
  delta: number,
): Promise<TorrentRequest | null> {
  const safeDelta = delta < 0 ? -1 : 1
  const mode = resolveBackend()
  if (mode === 'cosmos') {
    const c = await getCosmosContainer()
    try {
      const { resource } = await c.item(id, 'request').read<TorrentRequest & { pk: string }>()
      if (!resource) return null
      const updated: TorrentRequest = {
        id: resource.id,
        title: resource.title,
        category: resource.category,
        requestedBy: resource.requestedBy,
        requestedAtIso: resource.requestedAtIso,
        notes: resource.notes,
        votes: Math.max(0, (resource.votes ?? 0) + safeDelta),
        status: resource.status,
      }
      await c.items.upsert({ ...updated, pk: 'request' })
      return updated
    } catch {
      return null
    }
  }
  if (mode === 'postgres') {
    await ensurePgReady()
    const db = getPgPool()
    const cur = await db.query<{ payload: TorrentRequest }>(
      'SELECT payload FROM sv2_requests WHERE id = $1',
      [id],
    )
    if (!cur.rows[0]) return null
    const updated = {
      ...cur.rows[0].payload,
      votes: Math.max(0, cur.rows[0].payload.votes + safeDelta),
    }
    await db.query('UPDATE sv2_requests SET payload = $2::jsonb WHERE id = $1', [
      id,
      JSON.stringify(updated),
    ])
    return updated
  }
  const db = readLocalDb()
  const target = db.requests.find((r) => r.id === id)
  if (!target) return null
  target.votes = Math.max(0, target.votes + safeDelta)
  writeLocalDb(db)
  return target
}
