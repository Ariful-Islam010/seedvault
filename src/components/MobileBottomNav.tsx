import { Compass, MessageSquarePlus, Trophy, Upload } from 'lucide-react'
import type { NavView } from '../types'

interface MobileBottomNavProps {
  activeView: NavView
  onSelectView: (view: NavView) => void
}

const ITEMS: { id: NavView; label: string; icon: typeof Compass }[] = [
  { id: 'browse', label: 'Browse', icon: Compass },
  { id: 'top', label: 'Top', icon: Trophy },
  { id: 'requests', label: 'Requests', icon: MessageSquarePlus },
  { id: 'upload', label: 'Upload', icon: Upload },
]

export function MobileBottomNav({ activeView, onSelectView }: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-deep)]/95 backdrop-blur-sm lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="grid min-h-[56px] grid-cols-4">
        {ITEMS.map((item) => {
          const Icon = item.icon
          const isActive = activeView === item.id
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectView(item.id)}
              className={`ui-interactive flex min-h-[56px] flex-col items-center justify-center gap-1 px-2 text-[11px] font-medium ${
                isActive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon size={18} strokeWidth={1.5} />
              <span>{item.label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
