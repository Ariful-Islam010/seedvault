import {
  app,
  type HttpRequest,
  type HttpResponseInit,
  type InvocationContext,
} from '@azure/functions'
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

function handleError(context: InvocationContext, err: unknown): HttpResponseInit {
  context.error('API error:', err)
  return json(500, { error: 'Internal server error' })
}

app.http('health', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'health',
  handler: async (_request, context) => {
    try {
      const data = await getHealth()
      return json(200, data)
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
      const items = await listTorrents()
      return json(200, items)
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
      if (!body.title || body.title.trim().length < 4) {
        return json(400, { error: 'Title must be at least 4 characters' })
      }
      if (!body.category || !VALID_CATEGORIES.has(body.category)) {
        return json(400, { error: 'Invalid category' })
      }
      if (typeof body.sizeBytes !== 'number' || body.sizeBytes <= 0 || !body.sizeLabel) {
        return json(400, { error: 'Valid sizeBytes and sizeLabel are required' })
      }
      if (!body.description || body.description.trim().length < 12) {
        return json(400, { error: 'Description must be at least 12 characters' })
      }
      if (body.infoHash && body.infoHash.trim() && !/^[a-f0-9]{40}$/i.test(body.infoHash.trim())) {
        return json(400, { error: 'SHA-1 infoHash must be 40 hex characters' })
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
      return json(201, created)
    } catch (err) {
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
      const items = await listRequests()
      return json(200, items)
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
        bountyLabel: body.bountyLabel,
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
