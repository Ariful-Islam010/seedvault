import * as fs from 'node:fs'
import * as path from 'node:path'
import { Pool } from 'pg'
import { PUBLIC_TRACKERS, SEED_REQUESTS, SEED_TORRENTS, buildMagnetUri } from './seed'
import type {
  CreateRequestInput,
  CreateTorrentInput,
  HealthResponse,
  StorageBackend,
  TorrentComment,
  TorrentEntry,
  TorrentRequest,
} from './types'

interface LocalDatabase {
  torrents: TorrentEntry[]
  requests: TorrentRequest[]
}

const DB_DIR = path.resolve(__dirname, '..', '.data')
const DB_FILE = path.join(DB_DIR, 'db.json')

let pool: Pool | null = null
let pgReadyPromise: Promise<void> | null = null
let activeBackend: StorageBackend | null = null
let memoryDb: LocalDatabase | null = null

function cloneSeed(): LocalDatabase {
  return {
    torrents: JSON.parse(JSON.stringify(SEED_TORRENTS)) as TorrentEntry[],
    requests: JSON.parse(JSON.stringify(SEED_REQUESTS)) as TorrentRequest[],
  }
}

function generateHash(): string {
  const chars = '0123456789abcdef'
  let out = ''
  for (let i = 0; i < 40; i++) {
    out += chars[Math.floor(Math.random() * chars.length)]
  }
  return out
}

function isLocalDbUrl(url: string): boolean {
  return /localhost|127\.0\.0\.1|::1/i.test(url)
}

function getPgPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL ?? ''
    pool = new Pool({
      connectionString,
      ssl: isLocalDbUrl(connectionString) ? undefined : { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 10000,
    })
  }
  return pool
}

async function ensurePgReady(): Promise<void> {
  if (!pgReadyPromise) {
    pgReadyPromise = (async () => {
      const db = getPgPool()
      await db.query(`
        CREATE TABLE IF NOT EXISTS sv_torrents (
          id TEXT PRIMARY KEY,
          payload JSONB NOT NULL,
          uploaded_iso TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `)
      await db.query(`
        CREATE TABLE IF NOT EXISTS sv_comments (
          id TEXT PRIMARY KEY,
          torrent_id TEXT NOT NULL REFERENCES sv_torrents(id) ON DELETE CASCADE,
          author TEXT NOT NULL,
          trust TEXT NOT NULL,
          posted_at TEXT NOT NULL,
          body TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `)
      await db.query(`
        CREATE TABLE IF NOT EXISTS sv_requests (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          category TEXT NOT NULL,
          requested_by TEXT NOT NULL,
          requested_at TEXT NOT NULL,
          notes TEXT NOT NULL,
          votes INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'Open',
          bounty_label TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `)

      const torrentCountRes = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM sv_torrents')
      if (parseInt(torrentCountRes.rows[0]?.count ?? '0', 10) === 0) {
        for (const entry of SEED_TORRENTS) {
          const { comments, ...meta } = entry
          await db.query(
            `INSERT INTO sv_torrents (id, payload, uploaded_iso) VALUES ($1, $2::jsonb, $3) ON CONFLICT (id) DO NOTHING`,
            [entry.id, JSON.stringify(meta), entry.uploadedIso],
          )
          for (const c of comments) {
            await db.query(
              `INSERT INTO sv_comments (id, torrent_id, author, trust, posted_at, body) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING`,
              [c.id, entry.id, c.author, c.trust, c.postedAt, c.body],
            )
          }
        }
      }

      const reqCountRes = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM sv_requests')
      if (parseInt(reqCountRes.rows[0]?.count ?? '0', 10) === 0) {
        for (const r of SEED_REQUESTS) {
          await db.query(
            `INSERT INTO sv_requests (id, title, category, requested_by, requested_at, notes, votes, status, bounty_label)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO NOTHING`,
            [r.id, r.title, r.category, r.requestedBy, r.requestedAt, r.notes, r.votes, r.status, r.bountyLabel],
          )
        }
      }
    })().catch((err) => {
      pgReadyPromise = null
      throw err
    })
  }
  return pgReadyPromise
}

function resolveBackend(): StorageBackend {
  if (activeBackend) return activeBackend
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0) {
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

function readLocalDb(): LocalDatabase {
  const mode = resolveBackend()
  if (mode === 'file') {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8')
      const parsed = JSON.parse(raw) as LocalDatabase
      if (Array.isArray(parsed.torrents) && Array.isArray(parsed.requests)) {
        return parsed
      }
    } catch {
      // fall through to reseed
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

function buildTorrentRecord(input: CreateTorrentInput): TorrentEntry {
  const cleanHash = input.infoHash?.trim().toLowerCase()
  const finalHash = cleanHash && /^[a-f0-9]{40}$/.test(cleanHash) ? cleanHash : generateHash()
  const title = input.title.trim()
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 42)

  return {
    id: `sv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    title,
    category: input.category,
    subtags:
      input.subtags && input.subtags.length > 0
        ? input.subtags.slice(0, 4)
        : ['OSS'],
    verified: false,
    freeleech: Boolean(input.freeleech),
    sizeBytes: input.sizeBytes,
    sizeLabel: input.sizeLabel.trim().toUpperCase(),
    seeders: 1,
    leechers: 0,
    completed: 0,
    uploadedAt: 'Just now',
    uploadedIso: new Date().toISOString(),
    uploader: input.uploader?.trim() || 'community_peer',
    uploaderTrust: 'Member',
    infoHash: finalHash,
    magnetUri: buildMagnetUri(finalHash, title, PUBLIC_TRACKERS),
    license: input.license?.trim() || 'Open Source',
    description: input.description.trim(),
    files:
      input.files && input.files.length > 0
        ? input.files
        : [
            { path: `${slug || 'release'}.archive`, size: input.sizeLabel.trim().toUpperCase() },
            { path: 'SHA256SUMS', size: '128 B' },
          ],
    trackers: PUBLIC_TRACKERS,
    comments: [],
    trendingScore: 60,
    speedMbps: 12.5,
    peerActivity: [10, 12, 15, 18, 22, 26, 28, 30, 34, 38, 42, 46],
  }
}

export async function getHealth(): Promise<HealthResponse> {
  const mode = resolveBackend()
  if (mode === 'postgres') {
    await ensurePgReady()
    const db = getPgPool()
    const [tc, rc] = await Promise.all([
      db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM sv_torrents'),
      db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM sv_requests'),
    ])
    return {
      ok: true,
      service: 'seedvault-api',
      storage: 'postgres',
      torrentCount: parseInt(tc.rows[0]?.count ?? '0', 10),
      requestCount: parseInt(rc.rows[0]?.count ?? '0', 10),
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
    timestamp: new Date().toISOString(),
  }
}

export async function listTorrents(): Promise<TorrentEntry[]> {
  const mode = resolveBackend()
  if (mode === 'postgres') {
    await ensurePgReady()
    const db = getPgPool()
    const [torrentsRes, commentsRes] = await Promise.all([
      db.query<{ payload: Omit<TorrentEntry, 'comments'> }>(
        'SELECT payload FROM sv_torrents ORDER BY uploaded_iso DESC, created_at DESC',
      ),
      db.query<{
        id: string
        torrent_id: string
        author: string
        trust: TorrentComment['trust']
        posted_at: string
        body: string
      }>('SELECT id, torrent_id, author, trust, posted_at, body FROM sv_comments ORDER BY created_at ASC'),
    ])

    const byTorrent = new Map<string, TorrentComment[]>()
    for (const row of commentsRes.rows) {
      const list = byTorrent.get(row.torrent_id) ?? []
      list.push({
        id: row.id,
        author: row.author,
        trust: row.trust,
        postedAt: row.posted_at,
        body: row.body,
      })
      byTorrent.set(row.torrent_id, list)
    }

    return torrentsRes.rows.map((row) => ({
      ...row.payload,
      comments: byTorrent.get(row.payload.id) ?? [],
    }))
  }

  return readLocalDb().torrents
}

export async function getTorrent(id: string): Promise<TorrentEntry | null> {
  const mode = resolveBackend()
  if (mode === 'postgres') {
    await ensurePgReady()
    const db = getPgPool()
    const torrentRes = await db.query<{ payload: Omit<TorrentEntry, 'comments'> }>(
      'SELECT payload FROM sv_torrents WHERE id = $1',
      [id],
    )
    if (torrentRes.rows.length === 0) return null
    const commentsRes = await db.query<{
      id: string
      author: string
      trust: TorrentComment['trust']
      posted_at: string
      body: string
    }>('SELECT id, author, trust, posted_at, body FROM sv_comments WHERE torrent_id = $1 ORDER BY created_at ASC', [
      id,
    ])
    return {
      ...torrentRes.rows[0].payload,
      comments: commentsRes.rows.map((c) => ({
        id: c.id,
        author: c.author,
        trust: c.trust,
        postedAt: c.posted_at,
        body: c.body,
      })),
    }
  }

  const db = readLocalDb()
  return db.torrents.find((t) => t.id === id) ?? null
}

export async function createTorrent(input: CreateTorrentInput): Promise<TorrentEntry> {
  const entry = buildTorrentRecord(input)
  const mode = resolveBackend()

  if (mode === 'postgres') {
    await ensurePgReady()
    const db = getPgPool()
    const { comments: _comments, ...meta } = entry
    await db.query(
      'INSERT INTO sv_torrents (id, payload, uploaded_iso) VALUES ($1, $2::jsonb, $3)',
      [entry.id, JSON.stringify(meta), entry.uploadedIso],
    )
    return entry
  }

  const db = readLocalDb()
  db.torrents.unshift(entry)
  writeLocalDb(db)
  return entry
}

export async function addComment(
  torrentId: string,
  author: string,
  body: string,
): Promise<TorrentComment | null> {
  const comment: TorrentComment = {
    id: `c-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    author: author.trim() || 'guest_peer',
    trust: 'Member',
    postedAt: 'Just now',
    body: body.trim(),
  }

  const mode = resolveBackend()
  if (mode === 'postgres') {
    await ensurePgReady()
    const db = getPgPool()
    const exists = await db.query('SELECT 1 FROM sv_torrents WHERE id = $1', [torrentId])
    if (exists.rows.length === 0) return null
    await db.query(
      'INSERT INTO sv_comments (id, torrent_id, author, trust, posted_at, body) VALUES ($1, $2, $3, $4, $5, $6)',
      [comment.id, torrentId, comment.author, comment.trust, comment.postedAt, comment.body],
    )
    return comment
  }

  const db = readLocalDb()
  const target = db.torrents.find((t) => t.id === torrentId)
  if (!target) return null
  target.comments.push(comment)
  writeLocalDb(db)
  return comment
}

export async function listRequests(): Promise<TorrentRequest[]> {
  const mode = resolveBackend()
  if (mode === 'postgres') {
    await ensurePgReady()
    const db = getPgPool()
    const res = await db.query<{
      id: string
      title: string
      category: TorrentRequest['category']
      requested_by: string
      requested_at: string
      notes: string
      votes: number
      status: TorrentRequest['status']
      bounty_label: string
    }>(
      'SELECT id, title, category, requested_by, requested_at, notes, votes, status, bounty_label FROM sv_requests ORDER BY created_at DESC',
    )
    return res.rows.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      requestedBy: r.requested_by,
      requestedAt: r.requested_at,
      notes: r.notes,
      votes: r.votes,
      status: r.status,
      bountyLabel: r.bounty_label,
    }))
  }

  return readLocalDb().requests
}

export async function createRequest(input: CreateRequestInput): Promise<TorrentRequest> {
  const req: TorrentRequest = {
    id: `req-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    title: input.title.trim(),
    category: input.category,
    requestedBy: input.requestedBy?.trim() || 'community_member',
    requestedAt: 'Just now',
    notes: input.notes?.trim() || 'Prefer verified checksums and open-license distribution.',
    votes: 1,
    status: 'Open',
    bountyLabel: input.bountyLabel?.trim() || '1.5x Ratio',
  }

  const mode = resolveBackend()
  if (mode === 'postgres') {
    await ensurePgReady()
    const db = getPgPool()
    await db.query(
      `INSERT INTO sv_requests (id, title, category, requested_by, requested_at, notes, votes, status, bounty_label)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        req.id,
        req.title,
        req.category,
        req.requestedBy,
        req.requestedAt,
        req.notes,
        req.votes,
        req.status,
        req.bountyLabel,
      ],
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

  if (mode === 'postgres') {
    await ensurePgReady()
    const db = getPgPool()
    const res = await db.query<{
      id: string
      title: string
      category: TorrentRequest['category']
      requested_by: string
      requested_at: string
      notes: string
      votes: number
      status: TorrentRequest['status']
      bounty_label: string
    }>(
      `UPDATE sv_requests
       SET votes = GREATEST(0, votes + $2)
       WHERE id = $1
       RETURNING id, title, category, requested_by, requested_at, notes, votes, status, bounty_label`,
      [id, safeDelta],
    )
    if (res.rows.length === 0) return null
    const r = res.rows[0]
    return {
      id: r.id,
      title: r.title,
      category: r.category,
      requestedBy: r.requested_by,
      requestedAt: r.requested_at,
      notes: r.notes,
      votes: r.votes,
      status: r.status,
      bountyLabel: r.bounty_label,
    }
  }

  const db = readLocalDb()
  const target = db.requests.find((r) => r.id === id)
  if (!target) return null
  target.votes = Math.max(0, target.votes + safeDelta)
  writeLocalDb(db)
  return target
}
