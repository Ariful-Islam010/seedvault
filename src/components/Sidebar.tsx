import { useEffect, useRef } from 'react'
import {
  Compass,
  Trophy,
  MessageSquarePlus,
  Upload,
  X,
} from 'lucide-react'
import type { Category, NavView } from '../types'
import { CATEGORIES } from '../data/torrents'
import { CATEGORY_META, formatCompact } from '../utils/format'
import type { BackendStatus } from '../utils/api'

interface SidebarProps {
  activeView: NavView
  selectedCategory: Category | 'All'
  categoryCounts: Record<Category, number>
  totalCount: number
  totalDownloads: number
  backendStatus: BackendStatus
  mobileOpen: boolean
  onCloseMobile: () => void
  onSelectView: (view: NavView) => void
  onSelectCategory: (category: Category | 'All') => void
}

const NAV_ITEMS: { id: NavView; label: string; icon: typeof Compass }[] = [
  { id: 'browse', label: 'Browse', icon: Compass },
  { id: 'top', label: 'Top Seeded', icon: Trophy },
  { id: 'requests', label: 'Requests', icon: MessageSquarePlus },
  { id: 'upload', label: 'Upload', icon: Upload },
]

function BrandMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M12 3.2L19.6 7.6V16.4L12 20.8L4.4 16.4V7.6L12 3.2Z"
        stroke="var(--accent)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.6" fill="var(--text-primary)" />
    </svg>
  )
}

function SidebarContent({
  activeView,
  selectedCategory,
  categoryCounts,
  totalCount,
  totalDownloads,
  backendStatus,
  onSelectView,
  onSelectCategory,
  onCloseMobile,
  showCloseButton,
}: Omit<SidebarProps, 'mobileOpen'> & { showCloseButton?: boolean }) {
  const backendLabel =
    backendStatus === 'cosmos'
      ? 'Cosmos DB'
      : backendStatus === 'postgres'
        ? 'PostgreSQL'
        : backendStatus === 'file'
          ? 'Local DB'
          : backendStatus === 'memory'
            ? 'API Memory'
            : 'Offline Cache'
  const isApiLive = backendStatus !== 'local'

  return (
    <div className="flex h-full flex-col bg-[var(--bg-deep)] text-[var(--text-primary)]">
      <div className="flex h-[60px] shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-4">
        <button
          type="button"
          onClick={() => {
            onSelectView('browse')
            onSelectCategory('All')
            onCloseMobile()
          }}
          className="ui-interactive flex items-center gap-2.5 rounded-lg py-1 pr-2 text-left"
        >
          <BrandMark />
          <span className="text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
            SeedVault
          </span>
        </button>

        {showCloseButton && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="ui-interactive inline-flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-raised)] hover:text-[var(--text-primary)]"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        )}
      </div>

      <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-4">
        <div className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const isActive = activeView === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  onSelectView(item.id)
                  onCloseMobile()
                }}
                className={`ui-interactive flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[14px] ${
                  isActive
                    ? 'bg-[var(--bg-raised)] font-medium text-[var(--text-primary)] shadow-[var(--inset-highlight)]'
                    : 'font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon
                  size={16}
                  strokeWidth={1.5}
                  className={isActive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}
                />
                <span className="truncate">{item.label}</span>
              </button>
            )
          })}
        </div>

        <div className="mt-6">
          <div className="mb-2 px-2.5 text-[12px] font-medium text-[var(--text-muted)]">
            Categories
          </div>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                onSelectCategory('All')
                if (activeView === 'requests' || activeView === 'upload') {
                  onSelectView('browse')
                }
                onCloseMobile()
              }}
              className={`ui-interactive flex h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-[14px] ${
                selectedCategory === 'All' &&
                activeView !== 'requests' &&
                activeView !== 'upload'
                  ? 'bg-[var(--bg-raised)] font-medium text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span
                  className="h-2 w-2 shrink-0 rounded-full bg-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <span className="truncate">All categories</span>
              </span>
              <span className="font-mono text-[12px] text-[var(--text-muted)]">
                {totalCount}
              </span>
            </button>

            {CATEGORIES.map((category) => {
              const meta = CATEGORY_META[category]
              const isSelected =
                selectedCategory === category &&
                activeView !== 'requests' &&
                activeView !== 'upload'
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => {
                    onSelectCategory(category)
                    if (activeView === 'requests' || activeView === 'upload') {
                      onSelectView('browse')
                    }
                    onCloseMobile()
                  }}
                  className={`ui-interactive flex h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-[14px] ${
                    isSelected
                      ? 'bg-[var(--bg-raised)] font-medium text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: meta.dotColor }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{category}</span>
                  </span>
                  <span className="font-mono text-[12px] text-[var(--text-muted)]">
                    {categoryCounts[category] ?? 0}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </nav>

      {/* Real Database & Live Metrics Footer */}
      <div className="shrink-0 border-t border-[var(--border-hairline)] p-4">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-3">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: isApiLive ? 'var(--seeders)' : 'var(--accent)',
                }}
                aria-hidden="true"
              />
              {backendLabel}
            </span>
            <span className="font-mono text-[var(--text-muted)]">
              {isApiLive ? 'Live' : 'Local'}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-[var(--border-hairline)] pt-2.5 text-[12px]">
            <div>
              <div className="text-[var(--text-muted)]">Torrents</div>
              <div className="font-mono text-[var(--text-primary)]">{totalCount}</div>
            </div>
            <div>
              <div className="text-[var(--text-muted)]">Downloads</div>
              <div className="font-mono text-[var(--seeders)]">
                {formatCompact(totalDownloads)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function Sidebar(props: SidebarProps) {
  const { mobileOpen, onCloseMobile } = props
  const drawerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!mobileOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const closeBtn = drawerRef.current?.querySelector<HTMLElement>(
      'button[aria-label="Close navigation"]',
    )
    closeBtn?.focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile()
        return
      }
      if (e.key === 'Tab' && drawerRef.current) {
        const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )
        if (focusable.length === 0) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [mobileOpen, onCloseMobile])

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-[248px] lg:flex-col lg:border-r lg:border-[var(--border-hairline)]">
        <SidebarContent {...props} />
      </aside>

      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div
            className="anim-fade-in fixed inset-0 bg-black/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div
            ref={drawerRef}
            className="anim-drawer-left relative z-10 flex h-full w-[min(86vw,288px)] flex-col border-r border-[var(--border-hairline)] shadow-[var(--shadow-floating)]"
          >
            <SidebarContent {...props} showCloseButton />
          </div>
        </div>
      )}
    </>
  )
}
