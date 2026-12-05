import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { notificationsApi, type AppNotification } from '../../api/notifications'

const POLL_MS = 60_000

function ago(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return new Date(iso).toLocaleDateString()
}

/**
 * In-app notifications (points changes, finished research jobs, billing problems). Polled once a minute while
 * the tab is visible; the server keeps them, so nothing is missed while the app is closed.
 */
export function NotificationBell() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  const list = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationsApi.list(20),
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    staleTime: 30_000,
  })
  const markRead = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
  const markAll = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const unread = list.data?.unread ?? 0

  function openItem(n: AppNotification) {
    if (!n.readAt) markRead.mutate(n.id)
    setOpen(false)
    if (n.link && n.link.startsWith('/') && !n.link.startsWith('//')) navigate(n.link)
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg text-[#555555] hover:bg-[#f1f5f9]"
      >
        <Bell size={18} aria-hidden />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-[#0F766E] px-1 text-center text-[10px] font-semibold leading-[18px] text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-[#e0e0da] bg-white shadow-lg" role="dialog" aria-label="Notifications">
          <div className="flex items-center justify-between border-b border-[#e0e0da] px-4 py-2.5">
            <span className="text-sm font-semibold text-[#1a1a1a]">Notifications</span>
            {unread > 0 && (
              <button type="button" onClick={() => markAll.mutate()} disabled={markAll.isPending} className="text-xs font-medium text-[#0F766E] hover:underline">
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {list.isError ? (
              <p role="alert" className="px-4 py-6 text-sm text-red-600">Notifications could not be loaded.</p>
            ) : (list.data?.items ?? []).length === 0 ? (
              <p className="px-4 py-6 text-sm text-[#555555]">Nothing new. Points changes and finished research jobs show up here.</p>
            ) : (
              <ul>
                {list.data!.items.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => openItem(n)}
                      className={`block w-full px-4 py-3 text-left hover:bg-[#f8fafc] ${n.readAt ? '' : 'bg-[#f0f7f6]'}`}>
                      <span className="flex items-start justify-between gap-2">
                        <span className="text-sm font-medium text-[#1a1a1a]">{n.title}</span>
                        <span className="shrink-0 text-[11px] text-[#777777]">{ago(n.createdAt)}</span>
                      </span>
                      {n.body && <span className="mt-0.5 block text-xs text-[#555555] line-clamp-2">{n.body}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
