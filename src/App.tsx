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
import { Toast, type ToastState, type ToastTone } from './components/Toast'

const PAGE_SIZE = 12
const VALID_VIEWS = new Set<NavView>(['browse', 'top', 'requests', 'upload'])
const VALID_CATEGORIES = new Set<string>(CATEGORIES)

interface RouteState {
  view: NavView
  category: Category | 'All'
  torrentId: string | null
}

function readRouteFromUrl(): RouteState {
  try {
    const params = new URLSearchParams(window.location.search)
    const rawView = params.get('view') as NavView | null
    const view: NavView = rawView && VALID_VIEWS.has(rawView) ? rawView : 'browse'
    const rawCat = params.get('category')
    const category: Category | 'All' =
      rawCat && VALID_CATEGORIES.has(rawCat) ? (rawCat as Category) : 'All'
    const torrentId = params.get('torrent')?.trim() || null
    return { view, category, torrentId }
  } catch {
    return { view: 'browse', category: 'All', torrentId: null }
  }
}

function buildRouteUrl(state: RouteState): string {
  const params = new URLSearchParams()
  if (state.view !== 'browse') params.set('view', state.view)
  if (state.category !== 'All') params.set('category', state.category)
  if (state.torrentId) params.set('torrent', state.torrentId)
  const qs = params.toString()
  return `${window.location.pathname}${qs ? `?${qs}` : ''}`
}

export default function App() {
  const initialRoute = useMemo(() => readRouteFromUrl(), [])

  const [torrents, setTorrents] = useState<TorrentEntry[]>(
    () => loadLocalTorrents() ?? REAL_FALLBACK_CATALOG,
  )
  const [requests, setRequests] = useState<TorrentRequest[]>(() => {
    const upvoted = loadUpvotedIds()
    return loadLocalRequests().map((r) => ({ ...r, upvoted: upvoted.has(r.id) }))
  })
  const [isLoadingRequests, setIsLoadingRequests] = useState(true)
  const [backendStatus, setBackendStatus] = useState<BackendStatus>('local')
  const [apiConnected, setApiConnected] = useState(false)
  const [deleteTokens, setDeleteTokens] = useState<Record<string, string>>(() =>
    loadDeleteTokens(),
  )
  const [activeView, setActiveView] = useState<NavView>(initialRoute.view)
  const [selectedCategory, setSelectedCategory] = useState<Category | 'All'>(
    initialRoute.category,
  )
  const [activeTorrentId, setActiveTorrentId] = useState<string | null>(
    initialRoute.torrentId,
  )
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
  const [toast, setToast] = useState<ToastState | null>(null)

  const lastOpenerRef = useRef<HTMLElement | null>(null)
  const menuButtonRef = useRef<HTMLButtonElement | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const backendConnectedRef = useRef(false)
  const isPoppingRef = useRef(false)

  // Push browser history entries cleanly on route state changes
  const pushRoute = useCallback((next: RouteState) => {
    const nextUrl = buildRouteUrl(next)
    const currentUrl = `${window.location.pathname}${window.location.search}`
    if (nextUrl !== currentUrl) {
      window.history.pushState(next, '', nextUrl)
    }
  }, [])

  // Sync browser Back / Forward buttons
  useEffect(() => {
    const onPopState = () => {
      isPoppingRef.current = true
      const next = readRouteFromUrl()
      setActiveView(next.view)
      setSelectedCategory(next.category)
      setActiveTorrentId(next.torrentId)
      if (!next.torrentId) {
        window.setTimeout(() => {
          lastOpenerRef.current?.focus()
        }, 0)
      }
      window.setTimeout(() => {
        isPoppingRef.current = false
      }, 0)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Hydrate from backend API
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const health = await checkApiHealth()
        if (cancelled) return
        if (!health.connected) {
          setIsLoadingRequests(false)
          return
        }
        backendConnectedRef.current = true
        setApiConnected(true)
        setBackendStatus(health.storage)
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
      } finally {
        if (!cancelled) setIsLoadingRequests(false)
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

  const notify = useCallback((message: string, tone: ToastTone = 'success') => {
    setToast({ message, tone })
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(
      () => setToast(null),
      tone === 'error' ? 4000 : 2600,
    )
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

  // Keep document title synchronized with current route / open drawer
  useEffect(() => {
    if (activeTorrent) {
      document.title = `${activeTorrent.title} — SeedVault`
      return
    }
    const labels: Record<NavView, string> = {
      browse: selectedCategory === 'All' ? 'SeedVault — Open BitTorrent Directory' : `${selectedCategory} — SeedVault`,
      top: 'Top Seeded — SeedVault',
      requests: 'Requests — SeedVault',
      upload: 'Upload — SeedVault',
    }
    document.title = labels[activeView]
  }, [activeView, selectedCategory, activeTorrent])

  const handleCloseMobileNav = useCallback(() => {
    setMobileNavOpen(false)
    window.setTimeout(() => {
      menuButtonRef.current?.focus()
    }, 0)
  }, [])

  const handleSelectTorrent = useCallback(
    (torrent: TorrentEntry, opener?: HTMLElement | null) => {
      if (opener) lastOpenerRef.current = opener
      setActiveTorrentId(torrent.id)
      if (!isPoppingRef.current) {
        pushRoute({ view: activeView, category: selectedCategory, torrentId: torrent.id })
      }
    },
    [activeView, selectedCategory, pushRoute],
  )

  const handleCloseDrawer = useCallback(() => {
    setActiveTorrentId(null)
    if (!isPoppingRef.current) {
      pushRoute({ view: activeView, category: selectedCategory, torrentId: null })
    }
    window.setTimeout(() => {
      lastOpenerRef.current?.focus()
    }, 0)
  }, [activeView, selectedCategory, pushRoute])

  const handleDownloadTorrent = useCallback((torrent: TorrentEntry) => {
    setTorrents((prev) =>
      prev.map((t) =>
        t.id === torrent.id ? { ...t, downloads: (t.downloads ?? 0) + 1 } : t,
      ),
    )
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
        notify('Magnet URI copied to clipboard', 'success')
      } else {
        notify('Unable to copy magnet URI', 'error')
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
        if (onlineCount > 0) {
          notify(
            `Live swarm updated (${onlineCount} tracker${onlineCount === 1 ? '' : 's'} online)`,
            'success',
          )
        } else {
          notify('Trackers unreachable right now', 'info')
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Live scrape failed', 'error')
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
        pushRoute({ view: activeView, category: selectedCategory, torrentId: null })
        notify('Torrent deleted permanently', 'success')
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete torrent', 'error')
      }
    },
    [deleteTokens, notify, pushRoute, activeView, selectedCategory],
  )

  const handleAddComment = useCallback(
    async (torrentId: string, author: string, body: string): Promise<boolean> => {
      if (backendConnectedRef.current) {
        try {
          const saved = await addCommentApi(torrentId, author, body)
          setTorrents((prev) =>
            prev.map((t) =>
              t.id === torrentId ? { ...t, comments: [...t.comments, saved] } : t,
            ),
          )
          return true
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Failed to save comment', 'error')
          return false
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
      return true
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
      pushRoute({ view: 'browse', category: 'All', torrentId: torrent.id })
      notify('Published real torrent to database', 'success')
    },
    [notify, pushRoute],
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
          notify('Unable to sync vote with backend', 'error')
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
    }): Promise<boolean> => {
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
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Failed to submit request', 'error')
          return false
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
      notify('Request submitted', 'success')
      return true
    },
    [notify],
  )

  const handleResetFilters = useCallback(() => {
    setSelectedCategory('All')
    setStatusFilter('all')
    setSearchQuery('')
    setSortBy('seeders')
    pushRoute({ view: activeView, category: 'All', torrentId: activeTorrentId })
  }, [activeView, activeTorrentId, pushRoute])

  const handleSelectView = useCallback(
    (view: NavView) => {
      setActiveView(view)
      setActiveTorrentId(null)
      pushRoute({ view, category: selectedCategory, torrentId: null })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [selectedCategory, pushRoute],
  )

  const handleSelectCategory = useCallback(
    (cat: Category | 'All') => {
      const nextView: NavView =
        activeView === 'requests' || activeView === 'upload' ? 'browse' : activeView
      setSelectedCategory(cat)
      setActiveView(nextView)
      setActiveTorrentId(null)
      pushRoute({ view: nextView, category: cat, torrentId: null })
    },
    [activeView, pushRoute],
  )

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
        onCloseMobile={handleCloseMobileNav}
        onSelectView={handleSelectView}
        onSelectCategory={handleSelectCategory}
      />

      <div className="flex min-h-[100dvh] min-w-0 flex-col lg:pl-[248px]">
        <TopBar
          menuButtonRef={menuButtonRef}
          searchQuery={searchQuery}
          onSearchChange={(q) => {
            setSearchQuery(q)
            if (activeView === 'requests' || activeView === 'upload') {
              setActiveView('browse')
              pushRoute({ view: 'browse', category: selectedCategory, torrentId: null })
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
                onDownloadTorrent={handleDownloadTorrent}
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
              isLoading={isLoadingRequests}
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
        onDownloadTorrent={handleDownloadTorrent}
        onScrape={handleScrapeTorrent}
        onDelete={handleDeleteTorrent}
        onAddComment={handleAddComment}
        onNotify={notify}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  )
}
