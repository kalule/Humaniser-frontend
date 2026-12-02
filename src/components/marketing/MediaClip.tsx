import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import type { MediaAsset } from '../../content/home/media'
import { Poster } from './Poster'

const SIZES = '(min-width: 1024px) 50vw, 100vw'

/**
 * A real product clip. It starts as a lazily loaded, responsive poster picture (also what the prerender outputs),
 * becomes a muted, looping, inline video only when it comes near the screen, plays only while visible, and
 * never plays under reduced motion. An asset that has not been captured renders `fallback` (a marked
 * placeholder slot), never an invented picture.
 */
export function MediaClip({ asset, fallback, priority = false, className }: {
  asset: MediaAsset | undefined
  fallback?: ReactNode
  /** Above the fold: load the poster eagerly. */
  priority?: boolean
  className?: string
}) {
  const reduced = useReducedMotion()
  const wrapRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [near, setNear] = useState(false)
  const [visible, setVisible] = useState(false)
  const canPlay = !!asset?.video && !reduced

  useEffect(() => {
    const el = wrapRef.current
    if (!el || !canPlay || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) setNear(true)
      setVisible(e.intersectionRatio >= 0.35)
    }, { rootMargin: '200px 0px', threshold: [0, 0.35] })
    io.observe(el)
    return () => io.disconnect()
  }, [canPlay])

  useEffect(() => {
    const el = videoRef.current
    if (!el) return
    if (visible) void el.play().catch(() => { /* autoplay refused: the poster stays */ })
    else if (!el.paused) el.pause()
  }, [visible, near])

  if (!asset) return <div data-placeholder="media" className={className}>{fallback}</div>

  const frame = 'block h-auto w-full rounded-xl border border-brand-grey bg-white'
  const small = typeof window !== 'undefined' && window.innerWidth < 768
  return (
    <figure className={className}>
      <div ref={wrapRef}>
        {canPlay && near ? (
          <video
            ref={videoRef}
            className={frame}
            width={asset.width}
            height={asset.height}
            poster={small && asset.poster.webpSmall ? asset.poster.webpSmall : asset.poster.webp}
            muted
            loop
            playsInline
            preload="none"
            aria-label={asset.alt}
          >
            <source src={asset.video!.webm} type="video/webm" />
            <source src={asset.video!.mp4} type="video/mp4" />
          </video>
        ) : (
          <Poster asset={asset} alt={asset.alt} sizes={SIZES} priority={priority} className={frame} />
        )}
      </div>
      {asset.caption ? <figcaption className="mt-3 text-[14px] text-brand-slate-muted">{asset.caption}</figcaption> : null}
    </figure>
  )
}
