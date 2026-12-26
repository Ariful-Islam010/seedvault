import {
  app,
  type HttpRequest,
  type HttpResponseInit,
  type InvocationContext,
} from '@azure/functions'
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

function json(status: number, body: unknown): HttpResponseInit {
  return {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(body),
  }
}

async function readJson<T>(request: HttpRequest): Promise<T | null> {
  try {
    const raw = await request.text()
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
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

function handleError(context: InvocationContext, err: unknown): HttpResponseInit {
  if (err instanceof DuplicateTorrentError) {
    return json(409, { error: err.message, existingId: err.existingId })
  }
  if (err instanceof UnauthorizedDeleteError) {
    return json(403, { error: err.message })
  }
  context.error('API error:', err)
  return json(500, { error: 'Internal server error' })
}

app.http('health', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'health',
  handler: async (_request, context) => {
    try {
      return json(200, await getHealth())
    } catch (err) {
      return handleError(context, err)
    }
  },
})

app.http('torrentsList', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'torrents',
  handler: async (_request, context) => {
    try {
      return json(200, await listTorrents())
    } catch (err) {
      return handleError(context, err)
    }
  },
})

app.http('torrentsCreate', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'torrents',
  handler: async (request, context) => {
    try {
      const body = await readJson<Partial<CreateTorrentInput>>(request)
      if (!body) return json(400, { error: 'Invalid JSON payload' })
      if (!body.category || !VALID_CATEGORIES.has(body.category)) {
        return json(400, { error: 'Valid category is required' })
      }
      if (!body.torrentBase64 && !body.magnetUri) {
        return json(400, { error: 'Provide either a real .torrent file or a valid magnet:? URI' })
      }
      if (!body.description || body.description.trim().length < 6) {
        return json(400, { error: 'Provide a short description (at least 6 characters)' })
      }

      const result = await createRealTorrent({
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
      return json(201, result)
    } catch (err) {
      if (
        err instanceof Error &&
        !(err instanceof DuplicateTorrentError) &&
        !(err instanceof UnauthorizedDeleteError) &&
        /invalid|missing|magnet|torrent|limit|bencode|unterminated|truncated/i.test(err.message)
      ) {
        return json(400, { error: err.message })
      }
      return handleError(context, err)
    }
  },
})

app.http('torrentsGet', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'torrents/{id}',
  handler: async (request, context) => {
    try {
      const id = request.params.id
      if (!id) return json(400, { error: 'Missing torrent id' })
      const item = await getTorrent(id)
      if (!item) return json(404, { error: 'Torrent not found' })
      return json(200, item)
    } catch (err) {
      return handleError(context, err)
    }
  },
})

app.http('torrentsDelete', {
  methods: ['DELETE'],
  authLevel: 'anonymous',
  route: 'torrents/{id}',
  handler: async (request, context) => {
    try {
      const id = request.params.id
      if (!id) return json(400, { error: 'Missing torrent id' })
      const token = request.headers.get('x-delete-token') ?? ''
      const removed = await deleteTorrent(id, token)
      if (!removed) return json(404, { error: 'Torrent not found' })
      return json(200, { ok: true, id })
    } catch (err) {
      return handleError(context, err)
    }
  },
})

app.http('torrentsDownload', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'torrents/{id}/download',
  handler: async (request, context): Promise<HttpResponseInit> => {
    try {
      const id = request.params.id
      if (!id) return json(400, { error: 'Missing torrent id' })
      const res = await getTorrentBinary(id)
      if (!res) return json(404, { error: 'Torrent not found' })

      if (!res.buffer && res.torrent.sourceTorrentUrl) {
        await incrementDownload(id)
        return {
          status: 302,
          headers: {
            Location: res.torrent.sourceTorrentUrl,
            'Cache-Control': 'no-store',
          },
        }
      }
      if (!res.buffer) {
        return json(404, { error: 'No .torrent file stored for this magnet-only entry' })
      }

      await incrementDownload(id)
      const filename = `${safeFileSlug(res.torrent.title)}.torrent`
      return {
        status: 200,
        headers: {
          'Content-Type': 'application/x-bittorrent',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Content-Length': String(res.buffer.length),
          'Cache-Control': 'no-store',
        },
        body: res.buffer,
      }
    } catch (err) {
      return handleError(context, err)
    }
  },
})

app.http('torrentsMagnetHit', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'torrents/{id}/magnet-hit',
  handler: async (request, context) => {
    try {
      const id = request.params.id
      if (!id) return json(400, { error: 'Missing torrent id' })
      const updated = await incrementDownload(id)
      if (!updated) return json(404, { error: 'Torrent not found' })
      return json(200, { id: updated.id, downloads: updated.downloads })
    } catch (err) {
      return handleError(context, err)
    }
  },
})

app.http('torrentsScrape', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'torrents/{id}/scrape',
  handler: async (request, context) => {
    try {
      const id = request.params.id
      if (!id) return json(400, { error: 'Missing torrent id' })
      const updated = await scrapeAndUpdateTorrent(id)
      if (!updated) return json(404, { error: 'Torrent not found' })
      return json(200, updated)
    } catch (err) {
      return handleError(context, err)
    }
  },
})

app.http('torrentsComment', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'torrents/{id}/comments',
  handler: async (request, context) => {
    try {
      const id = request.params.id
      if (!id) return json(400, { error: 'Missing torrent id' })
      const body = await readJson<{ author?: string; body?: string }>(request)
      if (!body || !body.body || !body.body.trim()) {
        return json(400, { error: 'Comment body is required' })
      }
      const created = await addComment(id, body.author ?? '', body.body)
      if (!created) return json(404, { error: 'Torrent not found' })
      return json(201, created)
    } catch (err) {
      return handleError(context, err)
    }
  },
})

app.http('requestsList', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'requests',
  handler: async (_request, context) => {
    try {
      return json(200, await listRequests())
    } catch (err) {
      return handleError(context, err)
    }
  },
})

app.http('requestsCreate', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'requests',
  handler: async (request, context) => {
    try {
      const body = await readJson<Partial<CreateRequestInput>>(request)
      if (!body || !body.title || !body.title.trim()) {
        return json(400, { error: 'Request title is required' })
      }
      if (!body.category || !VALID_CATEGORIES.has(body.category)) {
        return json(400, { error: 'Invalid category' })
      }
      const created = await createRequest({
        title: body.title,
        category: body.category as Category,
        requestedBy: body.requestedBy,
        notes: body.notes,
      })
      return json(201, created)
    } catch (err) {
      return handleError(context, err)
    }
  },
})

app.http('requestsVote', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'requests/{id}/vote',
  handler: async (request, context) => {
    try {
      const id = request.params.id
      if (!id) return json(400, { error: 'Missing request id' })
      const body = await readJson<{ delta?: number }>(request)
      const delta = typeof body?.delta === 'number' ? body.delta : 1
      const updated = await toggleRequestVote(id, delta)
      if (!updated) return json(404, { error: 'Request not found' })
      return json(200, updated)
    } catch (err) {
      return handleError(context, err)
    }
  },
})
