export type Category =
  | 'Linux & OS'
  | 'Open Cinema'
  | 'Software'
  | 'Datasets'
  | 'Music & Audio'
  | 'Books & Docs'

export type NavView = 'browse' | 'top' | 'requests' | 'upload'

export type SortKey = 'seeders' | 'newest' | 'size' | 'downloads' | 'leechers'

export type StatusFilter = 'all' | 'verified' | 'has_torrent'

export type TorrentSourceType = 'official' | 'uploaded' | 'created' | 'magnet'

export interface TrackerStatus {
  url: string
  status: 'online' | 'offline'
  seeders?: number
  leechers?: number
  completed?: number
  latencyMs?: number
  error?: string
}

export interface TorrentFile {
  path: string
  sizeBytes?: number
  size: string
}

export interface TorrentComment {
  id: string
  author: string
  postedAtIso: string
  body: string
}

export interface TorrentEntry {
  id: string
  title: string
  category: Category
  subtags: string[]
  verified: boolean
  sizeBytes: number
  sizeLabel: string
  pieceLength?: number
  pieceCount?: number
  hasTorrentFile: boolean
  sourceTorrentUrl?: string
  sourceType: TorrentSourceType
  seeders: number | null
  leechers: number | null
  completed: number | null
  downloads: number
  lastScrapedIso?: string
  trackerStatuses?: TrackerStatus[]
  uploadedIso: string
  uploader: string
  infoHash: string
  magnetUri: string
  license: string
  description: string
  files: TorrentFile[]
  trackers: string[]
  comments: TorrentComment[]
}

export interface TorrentRequest {
  id: string
  title: string
  category: Category
  requestedBy: string
  requestedAtIso: string
  notes: string
  votes: number
  status: 'Open' | 'Filled'
  upvoted?: boolean
}
