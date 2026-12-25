export type Category =
  | 'Linux & OS'
  | 'Open Cinema'
  | 'Software'
  | 'Datasets'
  | 'Music & Audio'
  | 'Books & Docs'

export type NavView = 'browse' | 'trending' | 'top100' | 'requests' | 'upload'

export type UploaderTrust = 'Core' | 'Verified' | 'Member'

export type SortKey = 'seeders' | 'newest' | 'size' | 'leechers' | 'completed'

export type StatusFilter = 'all' | 'verified' | 'freeleech'

export interface TorrentFile {
  path: string
  size: string
}

export interface TorrentComment {
  id: string
  author: string
  trust: UploaderTrust
  postedAt: string
  body: string
}

export interface TorrentEntry {
  id: string
  title: string
  category: Category
  subtags: string[]
  verified: boolean
  freeleech: boolean
  featured?: boolean
  sizeBytes: number
  sizeLabel: string
  seeders: number
  leechers: number
  completed: number
  uploadedAt: string
  uploadedIso: string
  uploader: string
  uploaderTrust: UploaderTrust
  infoHash: string
  magnetUri: string
  license: string
  description: string
  files: TorrentFile[]
  trackers: string[]
  comments: TorrentComment[]
  trendingScore: number
  speedMbps: number
  peerActivity: number[]
}

export interface TorrentRequest {
  id: string
  title: string
  category: Category
  requestedBy: string
  requestedAt: string
  notes: string
  votes: number
  status: 'Open' | 'Filled'
  bountyLabel: string
  upvoted?: boolean
}
