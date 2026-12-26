import realSeedData from './realSeed.json'
import type { Category, TorrentEntry } from './types'

export const CATEGORIES: Category[] = [
  'Linux & OS',
  'Open Cinema',
  'Software',
  'Datasets',
  'Music & Audio',
  'Books & Docs',
]

export const PUBLIC_TRACKERS: string[] = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'https://tracker.bt4g.com:443/announce',
]

export interface RealSeedItem extends TorrentEntry {
  torrentBase64?: string
}

export const REAL_SEED_TORRENTS: RealSeedItem[] = realSeedData as unknown as RealSeedItem[]
