import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  Category,
  NavView,
  SortKey,
  StatusFilter,
  TorrentEntry,
  TorrentRequest,
} from './types'
import { CATEGORIES, REAL_FALLBACK_CATALOG } from './data/torrents'
import { copyToClipboard } from './utils/format'
import {
  addCommentApi,
  checkApiHealth,
  createRequestApi,
  createTorrentApi,
  deleteTorrentApi,
  fetchRequests,
  fetchTorrents,
  loadDeleteTokens,
  loadLocalRequests,
  loadLocalTorrents,
  loadUpvotedIds,
  recordMagnetHitApi,
  removeDeleteToken,
  saveDeleteToken,
  saveLocalRequests,
  saveLocalTorrents,
  saveUpvotedIds,
  scrapeTorrentApi,
  voteRequestApi,
  type BackendStatus,
  type CreateTorrentPayload,
} from './utils/api'
import { Sidebar } from './components/Sidebar'
import { TopBar } from './components/TopBar'
import { MobileBottomNav } from './components/MobileBottomNav'
import { StatsStrip } from './components/StatsStrip'
import { FeaturedStrip } from './components/FeaturedStrip'
import { TorrentTable } from './components/TorrentTable'
import { TorrentDetailDrawer } from './components/TorrentDetailDrawer'
import { RequestsView } from './components/RequestsView'
import { UploadView } from './components/UploadView'
import { Toast } from './components/Toast'

const PAGE_SIZE = 12

export default function App() {
  const [torrents, setTorrents] = useState<TorrentEntry[]>(
    () => loadLocalTorrents() ?? REAL_FALLBACK_CATALOG,
  )
  const [requests, setRequests] = useState<TorrentRequest[]>(() => {
    const upvoted = loadUpvotedIds()
    return loadLocalRequests().map((r) => ({ ...r, upvoted: upvoted.has(r.id) }))
  })
  const [backendStatus, setBackendStatus] = useState<BackendStatus>('local')
  const [apiConnected, setApiConnected] = useState(false)
  const [deleteTokens, setDeleteTokens] = useState<Record<string, string>>(() =>
    loadDeleteTokens(),
  )
  const [activeView, setActiveView] = useState<NavView>('browse')
  const [selectedCategory, setSelectedCategory] = useState<Category | 'All'>('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [sortBy, setSortBy] = useState<SortKey>('seeders')
  const [page, setPage] = useState(1)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return window.localStorage.getItem('sv-theme') === 'light' ? 'light' : 'dark'
    } catch {
      return 'dark'
    }
  })
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [activeTorrentId, setActiveTorrentId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const lastOpenerRef = useRef<HTMLElement | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const backendConnectedRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const health = await checkApiHealth()
      if (cancelled || !health.connected) return
      backendConnectedRef.current = true
      setApiConnected(true)
      setBackendStatus(health.storage)
      try {
        const [remoteTorrents, remoteRequests] = await Promise.all([
          fetchTorrents(),
          fetchRequests(),
        ])
        if (cancelled) return
        const upvoted = loadUpvotedIds()
        setTorrents(remoteTorrents)
        setRequests(remoteRequests.map((r) => ({ ...r, upvoted: upvoted.has(r.id) })))
      } catch {
        // Keep local cache if hydration fails temporarily
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (theme === 'light') {
      document.documentElement.setAttribute('data-theme', 'light')
      document.documentElement.style.backgroundColor = '#fafafa'
    } else {
      document.documentElement.removeAttribute('data-theme')
      document.documentElement.style.backgroundColor = '#141415'
    }
    try {
      window.localStorage.setItem('sv-theme', theme)
    } catch {
      // ignore storage errors
    }
  }, [theme])

  const notify = useCallback((message: string) => {
    setToast(message)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800)
  }, [])

  const categoryCounts = useMemo(() => {
    const counts = {} as Record<Category, number>
    for (const c of CATEGORIES) counts[c] = 0
    for (const t of torrents) {
      counts[t.category] = (counts[t.category] ?? 0) + 1
    }
    return counts
  }, [torrents])

  const totalDownloads = useMemo(
    () => torrents.reduce((sum, t) => sum + (t.downloads ?? 0), 0),
    [torrents],
  )

  const filteredTorrents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const base = torrents.filter((t) => {
      if (selectedCategory !== 'All' && t.category !== selectedCategory) return false
      if (statusFilter === 'verified' && !t.verified) return false
      if (statusFilter === 'has_torrent' && !t.hasTorrentFile) return false
      if (!q) return true
      return (
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.uploader.toLowerCase().includes(q) ||
        t.infoHash.toLowerCase().includes(q) ||
        t.subtags.some((tag) => tag.toLowerCase().includes(q))
      )
    })

    const effectiveSort: SortKey =
      activeView === 'top' && sortBy === 'seeders' ? 'seeders' : sortBy

    return [...base].sort((a, b) => {
      switch (effectiveSort) {
        case 'newest':
          return b.uploadedIso.localeCompare(a.uploadedIso)
        case 'size':
          return b.sizeBytes - a.sizeBytes
        case 'downloads':
          return (b.downloads ?? 0) - (a.downloads ?? 0)
        case 'leechers':
          return (b.leechers ?? -1) - (a.leechers ?? -1)
        case 'seeders':
        default:
          return (b.seeders ?? -1) - (a.seeders ?? -1)
      }
    })
  }, [torrents, selectedCategory, statusFilter, searchQuery, sortBy, activeView])

  useEffect(() => {
    setPage(1)
  }, [selectedCategory, statusFilter, searchQuery, sortBy, activeView])

  const paginatedTorrents = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE
    return filteredTorrents.slice(start, start + PAGE_SIZE)
  }, [filteredTorrents, page])

  const activeTorrent = useMemo(
    () => torrents.find((t) => t.id === activeTorrentId) ?? null,
    [torrents, activeTorrentId],
  )

  const handleSelectTorrent = useCallback(
    (torrent: TorrentEntry, opener?: HTMLElement | null) => {
      if (opener) lastOpenerRef.current = opener
      setActiveTorrentId(torrent.id)
    },
    [],
  )

  const handleCloseDrawer = useCallback(() => {
    setActiveTorrentId(null)
    window.setTimeout(() => {
      lastOpenerRef.current?.focus()
    }, 0)
  }, [])

  const handleMagnetHit = useCallback((torrent: TorrentEntry) => {
    if (backendConnectedRef.current) {
      recordMagnetHitApi(torrent.id)
        .then(({ downloads }) => {
          setTorrents((prev) =>
            prev.map((t) => (t.id === torrent.id ? { ...t, downloads } : t)),
          )
        })
        .catch(() => {})
    } else {
      setTorrents((prev) => {
        const next = prev.map((t) =>
          t.id === torrent.id ? { ...t, downloads: (t.downloads ?? 0) + 1 } : t,
        )
        saveLocalTorrents(next)
        return next
      })
    }
  }, [])

  const handleCopyMagnet = useCallback(
    async (torrent: TorrentEntry) => {
      const ok = await copyToClipboard(torrent.magnetUri)
      if (ok) {
        handleMagnetHit(torrent)
        notify('Magnet URI copied to clipboard')
      } else {
        notify('Unable to copy magnet URI')
      }
    },
    [handleMagnetHit, notify],
  )

  const handleScrapeTorrent = useCallback(
    async (torrentId: string) => {
      try {
        const updated = await scrapeTorrentApi(torrentId)
        setTorrents((prev) => prev.map((t) => (t.id === torrentId ? updated : t)))
        const onlineCount =
          updated.trackerStatuses?.filter((s) => s.status === 'online').length ?? 0
        notify(
          onlineCount > 0
            ? `Live swarm updated (${onlineCount} tracker${onlineCount === 1 ? '' : 's'} online)`
            : 'Trackers unreachable right now',
        )
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Live scrape failed')
      }
    },
    [notify],
  )

  const handleDeleteTorrent = useCallback(
    async (torrentId: string) => {
      const token = deleteTokens[torrentId]
      if (!token) return
      try {
        await deleteTorrentApi(torrentId, token)
        removeDeleteToken(torrentId)
        setDeleteTokens((prev) => {
          const next = { ...prev }
          delete next[torrentId]
          return next
        })
        setTorrents((prev) => prev.filter((t) => t.id !== torrentId))
        setActiveTorrentId(null)
        notify('Torrent deleted permanently')
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete torrent')
      }
    },
    [deleteTokens, notify],
  )

  const handleAddComment = useCallback(
    async (torrentId: string, author: string, body: string) => {
      if (backendConnectedRef.current) {
        try {
          const saved = await addCommentApi(torrentId, author, body)
          setTorrents((prev) =>
            prev.map((t) =>
              t.id === torrentId ? { ...t, comments: [...t.comments, saved] } : t,
            ),
          )
          return
        } catch {
          notify('Failed to save comment')
          return
        }
      }
      setTorrents((prev) => {
        const next = prev.map((t) =>
          t.id === torrentId
            ? {
                ...t,
                comments: [
                  ...t.comments,
                  {
                    id: `c-${Date.now()}`,
                    author,
                    postedAtIso: new Date().toISOString(),
                    body,
                  },
                ],
              }
            : t,
        )
        saveLocalTorrents(next)
        return next
      })
    },
    [notify],
  )

  const handlePublishTorrent = useCallback(
    async (payload: CreateTorrentPayload) => {
      if (!backendConnectedRef.current) {
        throw new Error(
          'Publishing real .torrent binaries requires the live Azure backend API.',
        )
      }
      const { torrent, deleteToken } = await createTorrentApi(payload)
      saveDeleteToken(torrent.id, deleteToken)
      setDeleteTokens((prev) => ({ ...prev, [torrent.id]: deleteToken }))
      setTorrents((prev) => [torrent, ...prev])
      setSelectedCategory('All')
      setStatusFilter('all')
      setSearchQuery('')
      setSortBy('newest')
      setActiveView('browse')
      setActiveTorrentId(torrent.id)
      notify('Published real torrent to database')
    },
    [notify],
  )

  const handleToggleRequestVote = useCallback(
    async (id: string) => {
      const current = requests.find((r) => r.id === id)
      if (!current) return
      const nextUpvoted = !current.upvoted
      const delta = nextUpvoted ? 1 : -1

      const upvotedIds = loadUpvotedIds()
      if (nextUpvoted) upvotedIds.add(id)
      else upvotedIds.delete(id)
      saveUpvotedIds(upvotedIds)

      setRequests((prev) => {
        const next = prev.map((r) =>
          r.id === id
            ? { ...r, upvoted: nextUpvoted, votes: Math.max(0, r.votes + delta) }
            : r,
        )
        if (!backendConnectedRef.current) saveLocalRequests(next)
        return next
      })

      if (backendConnectedRef.current) {
        try {
          const updated = await voteRequestApi(id, delta)
          setRequests((prev) =>
            prev.map((r) => (r.id === id ? { ...updated, upvoted: nextUpvoted } : r)),
          )
        } catch {
          notify('Unable to sync vote with backend')
        }
      }
    },
    [requests, notify],
  )

  const handleCreateRequest = useCallback(
    async (data: {
      title: string
      category: Category
      requestedBy?: string
      notes?: string
    }) => {
      let created: TorrentRequest = {
        id: `req-${Date.now()}`,
        title: data.title,
        category: data.category,
        requestedBy: data.requestedBy || 'anonymous',
        requestedAtIso: new Date().toISOString(),
        notes: data.notes || '',
        votes: 1,
        status: 'Open',
        upvoted: true,
      }
      if (backendConnectedRef.current) {
        try {
          const saved = await createRequestApi(data)
          created = { ...saved, upvoted: true }
        } catch {
          notify('Failed to submit request')
          return
        }
      }
      const upvotedIds = loadUpvotedIds()
      upvotedIds.add(created.id)
      saveUpvotedIds(upvotedIds)
      setRequests((prev) => {
        const next = [created, ...prev]
        if (!backendConnectedRef.current) saveLocalRequests(next)
        return next
      })
      notify('Request submitted')
    },
    [notify],
  )

  const handleResetFilters = useCallback(() => {
    setSelectedCategory('All')
    setStatusFilter('all')
    setSearchQuery('')
    setSortBy('seeders')
  }, [])

  const handleSelectView = useCallback((view: NavView) => {
    setActiveView(view)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const handleSelectCategory = useCallback((cat: Category | 'All') => {
    setSelectedCategory(cat)
    setActiveView((prev) => (prev === 'requests' || prev === 'upload' ? 'browse' : prev))
  }, [])

  const viewMeta: Record<NavView, { title: string; subtitle: string }> = {
    browse: {
      title: selectedCategory === 'All' ? 'Directory' : selectedCategory,
      subtitle:
        selectedCategory === 'All'
          ? 'Real BitTorrent files, verified SHA-1 infohashes, and live tracker swarm counts'
          : `Showing indexed releases in ${selectedCategory}`,
    },
    top: {
      title: 'Top Seeded',
      subtitle: 'Torrents ranked by live reported seeders from public trackers',
    },
    requests: {
      title: 'Requests',
      subtitle: 'Community queue',
    },
    upload: {
      title: 'Upload',
      subtitle: 'Publish a real .torrent file or Magnet URI',
    },
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-page)] text-[var(--text-primary)]">
      <Sidebar
        activeView={activeView}
        selectedCategory={selectedCategory}
        categoryCounts={categoryCounts}
        totalCount={torrents.length}
        totalDownloads={totalDownloads}
        backendStatus={backendStatus}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        onSelectView={handleSelectView}
        onSelectCategory={handleSelectCategory}
      />

      <div className="flex min-h-[100dvh] min-w-0 flex-col lg:pl-[248px]">
        <TopBar
          searchQuery={searchQuery}
          onSearchChange={(q) => {
            setSearchQuery(q)
            if (activeView === 'requests' || activeView === 'upload') {
              setActiveView('browse')
            }
          }}
          selectedCategory={selectedCategory}
          onCategoryChange={handleSelectCategory}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          mobileNavOpen={mobileNavOpen}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenUpload={() => handleSelectView('upload')}
        />

        <main className="mx-auto w-full max-w-[1440px] min-w-0 flex-1 space-y-6 px-4 pt-5 pb-24 lg:px-6 lg:py-6">
          {(activeView === 'browse' || activeView === 'top') && (
            <>
              <div className="flex flex-col gap-1">
                <h1 className="text-[24px] leading-tight font-medium tracking-tight text-[var(--text-primary)] sm:text-[28px]">
                  {viewMeta[activeView].title}
                </h1>
                <p className="text-[14px] text-[var(--text-secondary)]">
                  {viewMeta[activeView].subtitle}
                </p>
              </div>

              <StatsStrip torrents={torrents} />

              {activeView === 'browse' &&
                selectedCategory === 'All' &&
                !searchQuery.trim() && (
                  <FeaturedStrip
                    torrents={torrents}
                    onInspect={(t) => handleSelectTorrent(t)}
                  />
                )}

              <TorrentTable
                torrents={paginatedTorrents}
                totalMatches={filteredTorrents.length}
                page={page}
                pageSize={PAGE_SIZE}
                selectedId={activeTorrentId}
                apiConnected={apiConnected}
                statusFilter={statusFilter}
                sortBy={sortBy}
                onStatusFilterChange={setStatusFilter}
                onSortChange={setSortBy}
                onPageChange={(nextPage) => {
                  setPage(nextPage)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                onSelectTorrent={handleSelectTorrent}
                onOpenMagnet={handleMagnetHit}
                onCopyMagnet={handleCopyMagnet}
                onResetFilters={handleResetFilters}
                heading={activeView === 'top' ? 'Most seeded swarms' : 'All torrents'}
                subtitle={`${filteredTorrents.length} matching entries`}
              />
            </>
          )}

          {activeView === 'requests' && (
            <RequestsView
              requests={requests}
              onToggleVote={handleToggleRequestVote}
              onCreateRequest={handleCreateRequest}
            />
          )}

          {activeView === 'upload' && (
            <UploadView
              onPublish={handlePublishTorrent}
              onCancel={() => handleSelectView('browse')}
              onNotify={notify}
            />
          )}

          <footer className="border-t border-[var(--border-hairline)] pt-5 text-[12px] text-[var(--text-muted)]">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span>
                SeedVault — Open BitTorrent Directory · Real .torrent &amp; Magnet Indexing
              </span>
              <span className="font-mono">
                {backendStatus === 'cosmos'
                  ? 'Azure Cosmos DB · Free Tier'
                  : backendStatus === 'postgres'
                    ? 'PostgreSQL'
                    : backendStatus === 'file'
                      ? 'Local JSON DB'
                      : backendStatus === 'memory'
                        ? 'Azure Functions API'
                        : 'Static fallback'}
              </span>
            </div>
          </footer>
        </main>
      </div>

      <MobileBottomNav activeView={activeView} onSelectView={handleSelectView} />

      <TorrentDetailDrawer
        torrent={activeTorrent}
        apiConnected={apiConnected}
        canDelete={Boolean(activeTorrent && deleteTokens[activeTorrent.id])}
        onClose={handleCloseDrawer}
        onCopyMagnet={handleCopyMagnet}
        onOpenMagnet={handleMagnetHit}
        onScrape={handleScrapeTorrent}
        onDelete={handleDeleteTorrent}
        onAddComment={handleAddComment}
        onNotify={notify}
      />

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  )
}
