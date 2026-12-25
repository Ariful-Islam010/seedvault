import * as http from 'node:http'
import { CATEGORIES } from './seed'
import {
  addComment,
  createRequest,
  createTorrent,
  getHealth,
  getTorrent,
  listRequests,
  listTorrents,
  toggleRequestVote,
} from './store'
import type { Category, CreateRequestInput, CreateTorrentInput } from './types'

const VALID_CATEGORIES = new Set<string>(CATEGORIES)
const PORT = parseInt(process.env.PORT ?? '7071', 10)
const HOST = process.env.HOST ?? '127.0.0.1'

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  })
  res.end(JSON.stringify(body))
}

function readBody<T>(req: http.IncomingMessage): Promise<T | null> {
  return new Promise((resolve) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += String(chunk)
      if (raw.length > 1_000_000) req.destroy()
    })
    req.on('end', () => {
      if (!raw) return resolve(null)
      try {
        resolve(JSON.parse(raw) as T)
      } catch {
        resolve(null)
      }
    })
    req.on('error', () => resolve(null))
  })
}

const server = http.createServer(async (req, res) => {
  const method = req.method ?? 'GET'
  if (method === 'OPTIONS') {
    sendJson(res, 204, {})
    return
  }

  const parsedUrl = new URL(req.url ?? '/', `http://${HOST}:${PORT}`)
  const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/'

  try {
    if (method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, await getHealth())
    }

    if (method === 'GET' && pathname === '/api/torrents') {
      return sendJson(res, 200, await listTorrents())
    }

    if (method === 'POST' && pathname === '/api/torrents') {
      const body = await readBody<Partial<CreateTorrentInput>>(req)
      if (!body) return sendJson(res, 400, { error: 'Invalid JSON payload' })
      if (!body.title || body.title.trim().length < 4) {
        return sendJson(res, 400, { error: 'Title must be at least 4 characters' })
      }
      if (!body.category || !VALID_CATEGORIES.has(body.category)) {
        return sendJson(res, 400, { error: 'Invalid category' })
      }
      if (typeof body.sizeBytes !== 'number' || body.sizeBytes <= 0 || !body.sizeLabel) {
        return sendJson(res, 400, { error: 'Valid sizeBytes and sizeLabel are required' })
      }
      if (!body.description || body.description.trim().length < 12) {
        return sendJson(res, 400, { error: 'Description must be at least 12 characters' })
      }
      if (body.infoHash && body.infoHash.trim() && !/^[a-f0-9]{40}$/i.test(body.infoHash.trim())) {
        return sendJson(res, 400, { error: 'SHA-1 infoHash must be 40 hex characters' })
      }
      const created = await createTorrent({
        title: body.title,
        category: body.category as Category,
        sizeBytes: body.sizeBytes,
        sizeLabel: body.sizeLabel,
        subtags: Array.isArray(body.subtags) ? body.subtags : undefined,
        freeleech: body.freeleech,
        uploader: body.uploader,
        infoHash: body.infoHash,
        license: body.license,
        description: body.description,
        files: Array.isArray(body.files) ? body.files : undefined,
      })
      return sendJson(res, 201, created)
    }

    const torrentDetailMatch = pathname.match(/^\/api\/torrents\/([^/]+)$/)
    if (method === 'GET' && torrentDetailMatch) {
      const item = await getTorrent(decodeURIComponent(torrentDetailMatch[1]))
      if (!item) return sendJson(res, 404, { error: 'Torrent not found' })
      return sendJson(res, 200, item)
    }

    const commentMatch = pathname.match(/^\/api\/torrents\/([^/]+)\/comments$/)
    if (method === 'POST' && commentMatch) {
      const body = await readBody<{ author?: string; body?: string }>(req)
      if (!body || !body.body || !body.body.trim()) {
        return sendJson(res, 400, { error: 'Comment body is required' })
      }
      const created = await addComment(
        decodeURIComponent(commentMatch[1]),
        body.author ?? '',
        body.body,
      )
      if (!created) return sendJson(res, 404, { error: 'Torrent not found' })
      return sendJson(res, 201, created)
    }

    if (method === 'GET' && pathname === '/api/requests') {
      return sendJson(res, 200, await listRequests())
    }

    if (method === 'POST' && pathname === '/api/requests') {
      const body = await readBody<Partial<CreateRequestInput>>(req)
      if (!body || !body.title || !body.title.trim()) {
        return sendJson(res, 400, { error: 'Request title is required' })
      }
      if (!body.category || !VALID_CATEGORIES.has(body.category)) {
        return sendJson(res, 400, { error: 'Invalid category' })
      }
      const created = await createRequest({
        title: body.title,
        category: body.category as Category,
        requestedBy: body.requestedBy,
        notes: body.notes,
        bountyLabel: body.bountyLabel,
      })
      return sendJson(res, 201, created)
    }

    const voteMatch = pathname.match(/^\/api\/requests\/([^/]+)\/vote$/)
    if (method === 'POST' && voteMatch) {
      const body = await readBody<{ delta?: number }>(req)
      const delta = typeof body?.delta === 'number' ? body.delta : 1
      const updated = await toggleRequestVote(decodeURIComponent(voteMatch[1]), delta)
      if (!updated) return sendJson(res, 404, { error: 'Request not found' })
      return sendJson(res, 200, updated)
    }

    sendJson(res, 404, { error: 'Not found' })
  } catch (err) {
    console.error('Local API error:', err)
    sendJson(res, 500, { error: 'Internal server error' })
  }
})

server.listen(PORT, HOST, () => {
  console.log(`SeedVault local API running at http://${HOST}:${PORT}/api`)
})
