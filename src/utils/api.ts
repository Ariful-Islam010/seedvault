import type {
  Category,
  TorrentComment,
  TorrentEntry,
  TorrentRequest,
  TorrentSourceType,
} from '../types'

export type BackendStatus = 'cosmos' | 'postgres' | 'file' | 'memory' | 'local'

interface HealthPayload {
  ok: boolean
  storage: 'cosmos' | 'postgres' | 'file' | 'memory'
}

const LS_TORRENTS_KEY = 'sv2-torrents'
const LS_REQUESTS_KEY = 'sv2-requests'
const LS_UPVOTES_KEY = 'sv2-upvotes'
const LS_DELETE_TOKENS_KEY = 'sv2-delete-tokens'

export interface CreateTorrentPayload {
  torrentBase64?: string
  magnetUri?: string
  title?: string
  category: Category
  sizeBytes?: number
  sizeLabel?: string
  subtags?: string[]
  uploader?: string
  license?: string
  description: string
  sourceType?: TorrentSourceType
}

export interface CreateRequestPayload {
  title: string
  category: Category
  requestedBy?: string
  notes?: string
}

async function apiFetch<T>(path: string, init?: RequestInit, timeoutMs = 12000): Promise<T> {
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
    const data = await apiFetch<HealthPayload>('/api/health', undefined, 5000)
    if (data && data.ok && data.storage) {
      return { connected: true, storage: data.storage }
    }
    return { connected: false, storage: 'local' }
  } catch {
    return { connected: false, storage: 'local' }
  }
}

export function getDownloadUrl(id: string): string {
  return `/api/torrents/${encodeURIComponent(id)}/download`
}

export function fetchTorrents(): Promise<TorrentEntry[]> {
  return apiFetch<TorrentEntry[]>('/api/torrents')
}

export function createTorrentApi(
  payload: CreateTorrentPayload,
): Promise<{ torrent: TorrentEntry; deleteToken: string }> {
  return apiFetch<{ torrent: TorrentEntry; deleteToken: string }>('/api/torrents', {
    method: 'POST',
    body: JSON.stringify(payload),
  }, 20000)
}

export function scrapeTorrentApi(id: string): Promise<TorrentEntry> {
  return apiFetch<TorrentEntry>(`/api/torrents/${encodeURIComponent(id)}/scrape`, {
    method: 'POST',
  }, 15000)
}

export function recordMagnetHitApi(id: string): Promise<{ id: string; downloads: number }> {
  return apiFetch<{ id: string; downloads: number }>(
    `/api/torrents/${encodeURIComponent(id)}/magnet-hit`,
    { method: 'POST' },
  )
}

export function deleteTorrentApi(id: string, deleteToken: string): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>(`/api/torrents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'X-Delete-Token': deleteToken },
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

// Local browser fallback (for static GitHub Pages)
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

export function loadLocalRequests(): TorrentRequest[] {
  try {
    const raw = window.localStorage.getItem(LS_REQUESTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as TorrentRequest[]) : []
  } catch {
    return []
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
    // ignore
  }
}

export function loadDeleteTokens(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(LS_DELETE_TOKENS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export function saveDeleteToken(id: string, token: string): void {
  try {
    const all = loadDeleteTokens()
    all[id] = token
    window.localStorage.setItem(LS_DELETE_TOKENS_KEY, JSON.stringify(all))
  } catch {
    // ignore
  }
}

export function removeDeleteToken(id: string): void {
  try {
    const all = loadDeleteTokens()
    delete all[id]
    window.localStorage.setItem(LS_DELETE_TOKENS_KEY, JSON.stringify(all))
  } catch {
    // ignore
  }
}
