import * as http from 'node:http'
import { CATEGORIES } from './seed'
import {
  addComment,
  createRealTorrent,
  createRequest,
  deleteTorrent,
  DuplicateTorrentError,
  getHealth,
  getTorrent,
  getTorrentBinary,
  incrementDownload,
  listRequests,
  listTorrents,
  scrapeAndUpdateTorrent,
  toggleRequestVote,
  UnauthorizedDeleteError,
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
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Delete-Token',
  })
  res.end(JSON.stringify(body))
}

function readBody<T>(req: http.IncomingMessage): Promise<T | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let total = 0
    req.on('data', (chunk: Buffer) => {
      total += chunk.length
      if (total > 2_500_000) {
        req.destroy()
        resolve(null)
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) return resolve(null)
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as T)
      } catch {
        resolve(null)
      }
    })
    req.on('error', () => resolve(null))
  })
}

function safeFileSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 72) || 'seedvault-release'
  )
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
      if (!body.category || !VALID_CATEGORIES.has(body.category)) {
        return sendJson(res, 400, { error: 'Valid category is required' })
      }
      if (!body.torrentBase64 && !body.magnetUri) {
        return sendJson(res, 400, { error: 'Provide either a real .torrent file or a valid magnet:? URI' })
      }
      if (!body.description || body.description.trim().length < 6) {
        return sendJson(res, 400, { error: 'Provide a short description (at least 6 characters)' })
      }
      const created = await createRealTorrent({
        torrentBase64: body.torrentBase64,
        magnetUri: body.magnetUri,
        title: body.title,
        category: body.category as Category,
        sizeBytes: body.sizeBytes,
        sizeLabel: body.sizeLabel,
        subtags: Array.isArray(body.subtags) ? body.subtags : undefined,
        uploader: body.uploader,
        license: body.license,
        description: body.description,
        sourceType: body.sourceType,
      })
      return sendJson(res, 201, created)
    }

    const downloadMatch = pathname.match(/^\/api\/torrents\/([^/]+)\/download$/)
    if (method === 'GET' && downloadMatch) {
      const id = decodeURIComponent(downloadMatch[1])
      const result = await getTorrentBinary(id)
      if (!result) return sendJson(res, 404, { error: 'Torrent not found' })
      if (!result.buffer && result.torrent.sourceTorrentUrl) {
        await incrementDownload(id)
        res.writeHead(302, { Location: result.torrent.sourceTorrentUrl })
        res.end()
        return
      }
      if (!result.buffer) {
        return sendJson(res, 404, { error: 'No .torrent file stored for this magnet-only entry' })
      }
      await incrementDownload(id)
      const filename = `${safeFileSlug(result.torrent.title)}.torrent`
      res.writeHead(200, {
        'Content-Type': 'application/x-bittorrent',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(result.buffer.length),
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      })
      res.end(result.buffer)
      return
    }

    const magnetHitMatch = pathname.match(/^\/api\/torrents\/([^/]+)\/magnet-hit$/)
    if (method === 'POST' && magnetHitMatch) {
      const updated = await incrementDownload(decodeURIComponent(magnetHitMatch[1]))
      if (!updated) return sendJson(res, 404, { error: 'Torrent not found' })
      return sendJson(res, 200, { id: updated.id, downloads: updated.downloads })
    }

    const scrapeMatch = pathname.match(/^\/api\/torrents\/([^/]+)\/scrape$/)
    if (method === 'POST' && scrapeMatch) {
      const updated = await scrapeAndUpdateTorrent(decodeURIComponent(scrapeMatch[1]))
      if (!updated) return sendJson(res, 404, { error: 'Torrent not found' })
      return sendJson(res, 200, updated)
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

    const torrentDetailMatch = pathname.match(/^\/api\/torrents\/([^/]+)$/)
    if (method === 'GET' && torrentDetailMatch) {
      const item = await getTorrent(decodeURIComponent(torrentDetailMatch[1]))
      if (!item) return sendJson(res, 404, { error: 'Torrent not found' })
      return sendJson(res, 200, item)
    }
    if (method === 'DELETE' && torrentDetailMatch) {
      const token = String(req.headers['x-delete-token'] ?? '')
      const removed = await deleteTorrent(decodeURIComponent(torrentDetailMatch[1]), token)
      if (!removed) return sendJson(res, 404, { error: 'Torrent not found' })
      return sendJson(res, 200, { ok: true })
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
    if (err instanceof DuplicateTorrentError) {
      return sendJson(res, 409, { error: err.message, existingId: err.existingId })
    }
    if (err instanceof UnauthorizedDeleteError) {
      return sendJson(res, 403, { error: err.message })
    }
    if (
      err instanceof Error &&
      /invalid|missing|magnet|torrent|limit|bencode|unterminated|truncated/i.test(err.message)
    ) {
      return sendJson(res, 400, { error: err.message })
    }
    console.error('Local API error:', err)
    sendJson(res, 500, { error: 'Internal server error' })
  }
})

server.listen(PORT, HOST, () => {
  console.log(`SeedVault local API running at http://${HOST}:${PORT}/api`)
})
