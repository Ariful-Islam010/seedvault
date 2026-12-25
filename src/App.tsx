import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  Category,
  NavView,
  SortKey,
  StatusFilter,
  TorrentEntry,
  TorrentRequest,
} from './types'
import { CATEGORIES, INITIAL_REQUESTS, INITIAL_TORRENTS } from './data/torrents'
import { copyToClipboard } from './utils/format'
import {
  addCommentApi,
  checkApiHealth,
  createRequestApi,
  createTorrentApi,
  fetchRequests,
  fetchTorrents,
  loadLocalRequests,
  loadLocalTorrents,
  loadUpvotedIds,
  saveLocalRequests,
  saveLocalTorrents,
  saveUpvotedIds,
  voteRequestApi,
  type BackendStatus,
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
    () => loadLocalTorrents() ?? INITIAL_TORRENTS,
  )
  const [requests, setRequests] = useState<TorrentRequest[]>(() => {
    const upvoted = loadUpvotedIds()
    const base = loadLocalRequests() ?? INITIAL_REQUESTS
    return base.map((r) => ({ ...r, upvoted: upvoted.has(r.id) || r.upvoted }))
  })
  const [backendStatus, setBackendStatus] = useState<BackendStatus>('local')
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
        // Keep fallback state if hydration fails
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
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600)
  }, [])

  const categoryCounts = useMemo(() => {
    const counts = {} as Record<Category, number>
    for (const c of CATEGORIES) counts[c] = 0
    for (const t of torrents) {
      counts[t.category] = (counts[t.category] ?? 0) + 1
    }
    return counts
  }, [torrents])

  const filteredTorrents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const base = torrents.filter((t) => {
      if (selectedCategory !== 'All' && t.category !== selectedCategory) return false
      if (statusFilter === 'verified' && !t.verified) return false
      if (statusFilter === 'freeleech' && !t.freeleech) return false
      if (!q) return true
      return (
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.uploader.toLowerCase().includes(q) ||
        t.infoHash.toLowerCase().includes(q) ||
        t.subtags.some((tag) => tag.toLowerCase().includes(q))
      )
    })

    const sorted = [...base].sort((a, b) => {
      if (activeView === 'trending' && sortBy === 'seeders') {
        return b.trendingScore - a.trendingScore
      }
      if (activeView === 'top100' && sortBy === 'seeders') {
        return b.completed - a.completed
      }
      switch (sortBy) {
        case 'newest':
          return b.uploadedIso.localeCompare(a.uploadedIso)
        case 'size':
          return b.sizeBytes - a.sizeBytes
        case 'leechers':
          return b.leechers - a.leechers
        case 'completed':
          return b.completed - a.completed
        case 'seeders':
        default:
          return b.seeders - a.seeders
      }
    })

    return sorted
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

  const handleCopyMagnet = useCallback(
    async (torrent: TorrentEntry) => {
      const ok = await copyToClipboard(torrent.magnetUri)
      notify(ok ? 'Magnet URI copied to clipboard' : 'Unable to copy magnet URI')
    },
    [notify],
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
          notify('Failed to save comment to API')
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
                    trust: 'Member' as const,
                    postedAt: 'Just now',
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
    async (entry: TorrentEntry) => {
      let published = entry
      if (backendConnectedRef.current) {
        try {
          published = await createTorrentApi({
            title: entry.title,
            category: entry.category,
            sizeBytes: entry.sizeBytes,
            sizeLabel: entry.sizeLabel,
            subtags: entry.subtags,
            freeleech: entry.freeleech,
            uploader: entry.uploader,
            infoHash: entry.infoHash,
            license: entry.license,
            description: entry.description,
            files: entry.files,
          })
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Failed to publish to API')
          return
        }
      }

      setTorrents((prev) => {
        const next = [published, ...prev]
        if (!backendConnectedRef.current) saveLocalTorrents(next)
        return next
      })
      setSelectedCategory('All')
      setStatusFilter('all')
      setSearchQuery('')
      setSortBy('newest')
      setActiveView('browse')
      setActiveTorrentId(published.id)
      notify(
        backendConnectedRef.current
          ? 'Published torrent to backend API'
          : 'Saved torrent locally in browser',
      )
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
            prev.map((r) =>
              r.id === id ? { ...updated, upvoted: nextUpvoted } : r,
            ),
          )
        } catch {
          notify('Unable to sync vote with API')
        }
      }
    },
    [requests, notify],
  )

  const handleCreateRequest = useCallback(
    async (data: Omit<TorrentRequest, 'id' | 'votes' | 'requestedAt' | 'status'>) => {
      let created: TorrentRequest = {
        ...data,
        id: `req-${Date.now()}`,
        votes: 1,
        upvoted: true,
        requestedAt: 'Just now',
        status: 'Open',
      }

      if (backendConnectedRef.current) {
        try {
          const saved = await createRequestApi({
            title: data.title,
            category: data.category,
            requestedBy: data.requestedBy,
            notes: data.notes,
            bountyLabel: data.bountyLabel,
          })
          created = { ...saved, upvoted: true }
        } catch {
          notify('Failed to submit request to API')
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
      notify(
        backendConnectedRef.current
          ? 'Request saved to backend API'
          : 'Request saved locally in browser',
      )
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
          ? 'Open-source distributions, public-domain cinema, datasets, and verified archives'
          : `Showing verified and community entries in ${selectedCategory}`,
    },
    trending: {
      title: 'Trending',
      subtitle: 'Fastest-growing swarms over the past 24 hours',
    },
    top100: {
      title: 'Top 100',
      subtitle: 'Most completed torrents ranked by historical downloads',
    },
    requests: {
      title: 'Requests',
      subtitle: 'Community queue',
    },
    upload: {
      title: 'Upload',
      subtitle: 'Publish a new legal torrent entry',
    },
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-page)] text-[var(--text-primary)]">
      <Sidebar
        activeView={activeView}
        selectedCategory={selectedCategory}
        categoryCounts={categoryCounts}
        totalCount={torrents.length}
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
          {(activeView === 'browse' ||
            activeView === 'trending' ||
            activeView === 'top100') && (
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
                statusFilter={statusFilter}
                sortBy={sortBy}
                onStatusFilterChange={setStatusFilter}
                onSortChange={setSortBy}
                onPageChange={(nextPage) => {
                  setPage(nextPage)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                onSelectTorrent={handleSelectTorrent}
                onCopyMagnet={handleCopyMagnet}
                onResetFilters={handleResetFilters}
                heading={
                  activeView === 'trending'
                    ? 'Trending swarms'
                    : activeView === 'top100'
                      ? 'All-time top releases'
                      : 'All torrents'
                }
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
            />
          )}

          <footer className="border-t border-[var(--border-hairline)] pt-5 text-[12px] text-[var(--text-muted)]">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span>
                SeedVault indexes only open-source, Creative Commons, and public-domain media with SHA-256 verification.
              </span>
              <span className="font-mono">UI demo · Legal catalog</span>
            </div>
          </footer>
        </main>
      </div>

      <MobileBottomNav activeView={activeView} onSelectView={handleSelectView} />

      <TorrentDetailDrawer
        torrent={activeTorrent}
        onClose={handleCloseDrawer}
        onCopyMagnet={handleCopyMagnet}
        onAddComment={handleAddComment}
        onNotify={notify}
      />

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  )
}
