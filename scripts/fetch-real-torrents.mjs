import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const OFFICIAL_SOURCES = [
  {
    id: 'ubuntu-26-04-1-desktop-amd64',
    title: 'Ubuntu 26.04.1 LTS Desktop (amd64)',
    category: 'Linux & OS',
    subtags: ['LTS', 'Desktop', 'amd64'],
    license: 'GPLv2 / Open Source',
    uploader: 'canonical',
    description: 'Official Ubuntu 26.04.1 LTS Desktop amd64 installation ISO image released by Canonical Ltd.',
    sourceTorrentUrl: 'https://releases.ubuntu.com/26.04/ubuntu-26.04.1-desktop-amd64.iso.torrent',
  },
  {
    id: 'ubuntu-26-04-1-server-amd64',
    title: 'Ubuntu 26.04.1 LTS Live Server (amd64)',
    category: 'Linux & OS',
    subtags: ['LTS', 'Server', 'amd64'],
    license: 'GPLv2 / Open Source',
    uploader: 'canonical',
    description: 'Official Ubuntu 26.04.1 LTS Live Server amd64 installation ISO image released by Canonical Ltd.',
    sourceTorrentUrl: 'https://releases.ubuntu.com/26.04/ubuntu-26.04.1-live-server-amd64.iso.torrent',
  },
  {
    id: 'ubuntu-24-04-5-desktop-amd64',
    title: 'Ubuntu 24.04.5.1 LTS Desktop (amd64)',
    category: 'Linux & OS',
    subtags: ['LTS', 'Desktop', 'amd64'],
    license: 'GPLv2 / Open Source',
    uploader: 'canonical',
    description: 'Official Ubuntu 24.04.5.1 LTS (Noble Numbat) Desktop amd64 installation ISO image.',
    sourceTorrentUrl: 'https://releases.ubuntu.com/24.04/ubuntu-24.04.5.1-desktop-amd64.iso.torrent',
  },
  {
    id: 'ubuntu-24-04-5-server-amd64',
    title: 'Ubuntu 24.04.5 LTS Live Server (amd64)',
    category: 'Linux & OS',
    subtags: ['LTS', 'Server', 'amd64'],
    license: 'GPLv2 / Open Source',
    uploader: 'canonical',
    description: 'Official Ubuntu 24.04.5 LTS (Noble Numbat) Live Server amd64 installation ISO image.',
    sourceTorrentUrl: 'https://releases.ubuntu.com/24.04/ubuntu-24.04.5-live-server-amd64.iso.torrent',
  },
  {
    id: 'debian-13-8-0-netinst-amd64',
    title: 'Debian 13.8.0 Netinst (amd64)',
    category: 'Linux & OS',
    subtags: ['Stable', 'Netinst', 'amd64'],
    license: 'DFSG Free Software',
    uploader: 'debian-cd',
    description: 'Official Debian 13.8.0 amd64 network installation ISO image from cdimage.debian.org.',
    sourceTorrentUrl: 'https://cdimage.debian.org/debian-cd/current/amd64/bt-cd/debian-13.8.0-amd64-netinst.iso.torrent',
  },
  {
    id: 'blender-big-buck-bunny',
    title: 'Big Buck Bunny (Blender Open Movie)',
    category: 'Open Cinema',
    subtags: ['CC-BY', 'Animation', 'Archive'],
    license: 'CC BY 3.0',
    uploader: 'blender_org',
    description: 'Official Internet Archive torrent for the Blender Foundation open movie Big Buck Bunny.',
    sourceTorrentUrl: 'https://archive.org/download/BigBuckBunny_124/BigBuckBunny_124_archive.torrent',
  },
  {
    id: 'blender-elephants-dream',
    title: 'Elephants Dream (Blender Open Movie)',
    category: 'Open Cinema',
    subtags: ['CC-BY', 'Animation', 'Archive'],
    license: 'CC BY 2.5',
    uploader: 'blender_org',
    description: 'Official Internet Archive torrent for the world’s first open movie Elephants Dream.',
    sourceTorrentUrl: 'https://archive.org/download/ElephantsDream/ElephantsDream_archive.torrent',
  },
  {
    id: 'blender-sintel',
    title: 'Sintel (Blender Open Movie)',
    category: 'Open Cinema',
    subtags: ['CC-BY', 'Animation', 'Archive'],
    license: 'CC BY 3.0',
    uploader: 'blender_org',
    description: 'Official Internet Archive torrent for the Blender Foundation animated short film Sintel.',
    sourceTorrentUrl: 'https://archive.org/download/Sintel/Sintel_archive.torrent',
  },
  {
    id: 'blender-tears-of-steel',
    title: 'Tears of Steel (Blender Open Sci-Fi)',
    category: 'Open Cinema',
    subtags: ['CC-BY', 'Sci-Fi', 'Archive'],
    license: 'CC BY 3.0',
    uploader: 'blender_org',
    description: 'Official Internet Archive torrent for Blender Institute live-action/VFX short film Tears of Steel.',
    sourceTorrentUrl: 'https://archive.org/download/Tears-of-Steel/Tears-of-Steel_archive.torrent',
  },
]

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const val = bytes / Math.pow(1024, idx)
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(2)} ${units[idx]}`
}

function decodeAt(buf, offset, captureInfo = false) {
  const b = buf[offset]
  if (b === 0x69) {
    const end = buf.indexOf(0x65, offset + 1)
    return { value: Number(buf.subarray(offset + 1, end).toString('ascii')), next: end + 1 }
  }
  if (b === 0x6c) {
    const list = []
    let pos = offset + 1
    while (buf[pos] !== 0x65) {
      const r = decodeAt(buf, pos)
      list.push(r.value)
      pos = r.next
    }
    return { value: list, next: pos + 1 }
  }
  if (b === 0x64) {
    const dict = Object.create(null)
    let pos = offset + 1
    let infoRange
    while (buf[pos] !== 0x65) {
      const kr = decodeAt(buf, pos)
      const key = kr.value.toString('utf8')
      const vs = kr.next
      const vr = decodeAt(buf, vs)
      if (captureInfo && key === 'info') infoRange = [vs, vr.next]
      dict[key] = vr.value
      pos = vr.next
    }
    return { value: dict, next: pos + 1, infoRange }
  }
  const colon = buf.indexOf(0x3a, offset)
  const len = Number(buf.subarray(offset, colon).toString('ascii'))
  const start = colon + 1
  return { value: buf.subarray(start, start + len), next: start + len }
}

function parseTorrent(buf) {
  const { value: root, infoRange } = decodeAt(buf, 0, true)
  const info = root.info
  const infoHash = crypto.createHash('sha1').update(buf.subarray(infoRange[0], infoRange[1])).digest('hex')
  const name = (info['name.utf-8'] || info.name || Buffer.from(infoHash)).toString('utf8')
  const pieceLength = Number(info['piece length'] || 0)
  const pieceCount = info.pieces ? Math.floor(info.pieces.length / 20) : 0
  const files = []
  let sizeBytes = 0
  if (Array.isArray(info.files)) {
    for (const f of info.files) {
      const len = Number(f.length || 0)
      const pathArr = f['path.utf-8'] || f.path || []
      const filePath = pathArr.map((p) => p.toString('utf8')).join('/')
      sizeBytes += len
      files.push({ path: filePath, sizeBytes: len, size: formatBytes(len) })
    }
  } else {
    sizeBytes = Number(info.length || 0)
    files.push({ path: name, sizeBytes, size: formatBytes(sizeBytes) })
  }
  const trackers = new Set()
  if (root.announce) trackers.add(root.announce.toString('utf8').trim())
  if (Array.isArray(root['announce-list'])) {
    for (const tier of root['announce-list']) {
      if (Array.isArray(tier)) {
        for (const t of tier) trackers.add(t.toString('utf8').trim())
      }
    }
  }
  const creationDate = root['creation date'] ? new Date(Number(root['creation date']) * 1000).toISOString() : undefined
  return {
    infoHash,
    name,
    pieceLength,
    pieceCount,
    files: files.slice(0, 60),
    sizeBytes,
    sizeLabel: formatBytes(sizeBytes),
    trackers: Array.from(trackers).filter((t) => /^(https?|udp):\/\//i.test(t)),
    uploadedIso: creationDate || new Date().toISOString(),
  }
}

function buildMagnet(infoHash, title, trackers) {
  const params = new URLSearchParams()
  params.set('dn', title)
  for (const tr of trackers.slice(0, 8)) params.append('tr', tr)
  return `magnet:?xt=urn:btih:${infoHash}&${params.toString()}`
}

async function scrapeHttp(infoHash, announceUrl) {
  const idx = announceUrl.lastIndexOf('/')
  if (idx === -1) return null
  const tail = announceUrl.slice(idx + 1)
  if (!tail.startsWith('announce')) return null
  const scrapeBase = announceUrl.slice(0, idx + 1) + tail.replace(/^announce/, 'scrape')
  const raw = Buffer.from(infoHash, 'hex')
  const enc = Array.from(raw).map((b) => `%${b.toString(16).padStart(2, '0').toUpperCase()}`).join('')
  const sep = scrapeBase.includes('?') ? '&' : '?'
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  const started = Date.now()
  try {
    const res = await fetch(`${scrapeBase}${sep}info_hash=${enc}`, { signal: controller.signal })
    if (!res.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    const { value } = decodeAt(buf, 0)
    const entry = value?.files ? Object.values(value.files)[0] : null
    if (!entry) return null
    return {
      url: announceUrl,
      status: 'online',
      seeders: Number(entry.complete ?? 0),
      leechers: Number(entry.incomplete ?? 0),
      completed: Number(entry.downloaded ?? 0),
      latencyMs: Date.now() - started,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function main() {
  const backendItems = []
  const frontendItems = []

  for (const src of OFFICIAL_SOURCES) {
    try {
      process.stdout.write(`Fetching ${src.id} ... `)
      const res = await fetch(src.sourceTorrentUrl, {
        redirect: 'follow',
        headers: { 'User-Agent': 'SeedVault/2.0' },
      })
      if (!res.ok) {
        console.log(`SKIP (HTTP ${res.status})`)
        continue
      }
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf[0] !== 0x64) {
        console.log('SKIP (not bencode)')
        continue
      }
      const parsed = parseTorrent(buf)
      const trackerStatuses = []
      let seeders = null
      let leechers = null
      let completed = null

      for (const tr of parsed.trackers.filter((t) => /^https?:\/\//i.test(t)).slice(0, 3)) {
        const s = await scrapeHttp(parsed.infoHash, tr)
        if (s) {
          trackerStatuses.push(s)
          seeders = Math.max(seeders ?? 0, s.seeders)
          leechers = Math.max(leechers ?? 0, s.leechers)
          completed = Math.max(completed ?? 0, s.completed)
        }
      }

      const base = {
        id: src.id,
        title: src.title,
        category: src.category,
        subtags: src.subtags,
        verified: true,
        sizeBytes: parsed.sizeBytes,
        sizeLabel: parsed.sizeLabel,
        pieceLength: parsed.pieceLength,
        pieceCount: parsed.pieceCount,
        hasTorrentFile: true,
        sourceTorrentUrl: src.sourceTorrentUrl,
        sourceType: 'official',
        seeders,
        leechers,
        completed,
        downloads: 0,
        lastScrapedIso: trackerStatuses.length > 0 ? new Date().toISOString() : undefined,
        trackerStatuses,
        uploadedIso: parsed.uploadedIso,
        uploader: src.uploader,
        infoHash: parsed.infoHash,
        magnetUri: buildMagnet(parsed.infoHash, parsed.name, parsed.trackers),
        license: src.license,
        description: src.description,
        files: parsed.files,
        trackers: parsed.trackers,
        comments: [],
      }

      frontendItems.push(base)
      backendItems.push({
        ...base,
        // Inline raw binary base64 only if <= 600 KB so Cosmos DB & API stay light
        torrentBase64: buf.length <= 600_000 ? buf.toString('base64') : undefined,
      })
      console.log(`OK (${buf.length} B, hash=${parsed.infoHash.slice(0, 10)}…, S=${seeders ?? '—'}, L=${leechers ?? '—'})`)
    } catch (err) {
      console.log(`ERR (${err.message})`)
    }
  }

  fs.mkdirSync(path.resolve('api/src'), { recursive: true })
  fs.mkdirSync(path.resolve('src/data'), { recursive: true })
  fs.writeFileSync(path.resolve('api/src/realSeed.json'), JSON.stringify(backendItems, null, 2))
  fs.writeFileSync(path.resolve('src/data/realCatalog.json'), JSON.stringify(frontendItems, null, 2))
  console.log(`\nSaved ${frontendItems.length} real verified official torrents to api/src/realSeed.json & src/data/realCatalog.json`)
}

main()
