import type {
  Category,
  TorrentComment,
  TorrentEntry,
  TorrentRequest,
} from '../types'

export type BackendStatus = 'postgres' | 'file' | 'memory' | 'local'

interface HealthPayload {
  ok: boolean
  storage: 'postgres' | 'file' | 'memory'
}

const LS_TORRENTS_KEY = 'sv-torrents-v1'
const LS_REQUESTS_KEY = 'sv-requests-v1'
const LS_UPVOTES_KEY = 'sv-upvotes-v1'

export interface CreateTorrentPayload {
  title: string
  category: Category
  sizeBytes: number
  sizeLabel: string
  subtags: string[]
  freeleech: boolean
  uploader?: string
  infoHash?: string
  license?: string
  description: string
  files?: TorrentEntry['files']
}

export interface CreateRequestPayload {
  title: string
  category: Category
  requestedBy?: string
  notes?: string
  bountyLabel?: string
}

async function apiFetch<T>(path: string, init?: RequestInit, timeoutMs = 4500): Promise<T> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
    })
    if (!res.ok) {
      let msg = `Request failed (${res.status})`
      try {
        const err = (await res.json()) as { error?: string }
        if (err.error) msg = err.error
      } catch {
        // ignore JSON parse error
      }
      throw new Error(msg)
    }
    return (await res.json()) as T
  } finally {
    window.clearTimeout(timer)
  }
}

export async function checkApiHealth(): Promise<{ connected: boolean; storage: BackendStatus }> {
  try {
    const data = await apiFetch<HealthPayload>('/api/health', undefined, 2500)
    if (data && data.ok && data.storage) {
      return { connected: true, storage: data.storage }
    }
    return { connected: false, storage: 'local' }
  } catch {
    return { connected: false, storage: 'local' }
  }
}

export function fetchTorrents(): Promise<TorrentEntry[]> {
  return apiFetch<TorrentEntry[]>('/api/torrents')
}

export function createTorrentApi(payload: CreateTorrentPayload): Promise<TorrentEntry> {
  return apiFetch<TorrentEntry>('/api/torrents', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function addCommentApi(
  torrentId: string,
  author: string,
  body: string,
): Promise<TorrentComment> {
  return apiFetch<TorrentComment>(`/api/torrents/${encodeURIComponent(torrentId)}/comments`, {
    method: 'POST',
    body: JSON.stringify({ author, body }),
  })
}

export function fetchRequests(): Promise<TorrentRequest[]> {
  return apiFetch<TorrentRequest[]>('/api/requests')
}

export function createRequestApi(payload: CreateRequestPayload): Promise<TorrentRequest> {
  return apiFetch<TorrentRequest>('/api/requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function voteRequestApi(id: string, delta: number): Promise<TorrentRequest> {
  return apiFetch<TorrentRequest>(`/api/requests/${encodeURIComponent(id)}/vote`, {
    method: 'POST',
    body: JSON.stringify({ delta }),
  })
}

export function loadLocalTorrents(): TorrentEntry[] | null {
  try {
    const raw = window.localStorage.getItem(LS_TORRENTS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as TorrentEntry[]) : null
  } catch {
    return null
  }
}

export function saveLocalTorrents(items: TorrentEntry[]): void {
  try {
    window.localStorage.setItem(LS_TORRENTS_KEY, JSON.stringify(items))
  } catch {
    // ignore quota errors
  }
}

export function loadLocalRequests(): TorrentRequest[] | null {
  try {
    const raw = window.localStorage.getItem(LS_REQUESTS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as TorrentRequest[]) : null
  } catch {
    return null
  }
}

export function saveLocalRequests(items: TorrentRequest[]): void {
  try {
    window.localStorage.setItem(LS_REQUESTS_KEY, JSON.stringify(items))
  } catch {
    // ignore quota errors
  }
}

export function loadUpvotedIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(LS_UPVOTES_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? new Set(parsed as string[]) : new Set()
  } catch {
    return new Set()
  }
}

export function saveUpvotedIds(ids: Set<string>): void {
  try {
    window.localStorage.setItem(LS_UPVOTES_KEY, JSON.stringify(Array.from(ids)))
  } catch {
    // ignore storage errors
  }
}
