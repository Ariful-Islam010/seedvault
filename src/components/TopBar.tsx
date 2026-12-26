import { useEffect, useRef } from 'react'
import { Menu, Search, Sun, Moon, Upload, X } from 'lucide-react'
import type { Category } from '../types'
import { CATEGORIES } from '../data/torrents'

interface TopBarProps {
  searchQuery: string
  onSearchChange: (q: string) => void
  selectedCategory: Category | 'All'
  onCategoryChange: (cat: Category | 'All') => void
  theme: 'dark' | 'light'
  onToggleTheme: () => void
  mobileNavOpen: boolean
  onOpenMobileNav: () => void
  onOpenUpload: () => void
  menuButtonRef?: React.RefObject<HTMLButtonElement | null>
}

export function TopBar({
  searchQuery,
  onSearchChange,
  selectedCategory,
  onCategoryChange,
  theme,
  onToggleTheme,
  mobileNavOpen,
  onOpenMobileNav,
  onOpenUpload,
  menuButtonRef,
}: TopBarProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <header className="sticky top-0 z-20 flex h-[60px] items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-page)]/95 px-4 backdrop-blur-sm sm:gap-3 lg:px-6">
      {/* Mobile menu button — exact same height as adjacent controls */}
      <button
        ref={menuButtonRef}
        type="button"
        onClick={onOpenMobileNav}
        aria-expanded={mobileNavOpen}
        aria-controls="mobile-nav-drawer"
        aria-label="Open navigation"
        className="ui-interactive inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-raised)] lg:hidden"
      >
        <Menu size={18} strokeWidth={1.5} />
      </button>

      {/* Search + Category inline bar */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <div className="relative flex min-w-0 flex-1 items-center">
          <Search
            size={16}
            strokeWidth={1.5}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 text-[var(--text-muted)]"
          />
          <input
            ref={inputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search"
            aria-label="Search torrents"
            className={`ui-interactive h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] pl-9 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 sm:text-[14px] lg:h-10 ${
              searchQuery ? 'pr-10' : 'pr-3 sm:pr-10'
            }`}
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="ui-interactive absolute right-1.5 inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X size={14} strokeWidth={1.5} />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 hidden rounded border border-[var(--border-strong)] bg-[var(--bg-card)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--text-muted)] sm:inline-block"
            >
              /
            </kbd>
          )}
        </div>

        <label className="sr-only" htmlFor="topbar-category">
          Category filter
        </label>
        <select
          id="topbar-category"
          value={selectedCategory}
          onChange={(e) => onCategoryChange(e.target.value as Category | 'All')}
          className="ui-interactive hidden h-11 shrink-0 cursor-pointer rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-raised)] px-3 text-[14px] text-[var(--text-primary)] hover:border-[var(--border-strong)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/35 sm:block lg:h-10"
        >
          <option value="All">All categories</option>
          {CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Right actions */}
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
          className="ui-interactive inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] lg:h-10 lg:w-10"
        >
          {theme === 'dark' ? (
            <Sun size={16} strokeWidth={1.5} />
          ) : (
            <Moon size={16} strokeWidth={1.5} />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenUpload}
          className="ui-interactive hidden h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-3.5 text-[14px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] sm:inline-flex lg:h-10"
        >
          <Upload size={16} strokeWidth={1.75} />
          <span>Upload</span>
        </button>
      </div>
    </header>
  )
}
