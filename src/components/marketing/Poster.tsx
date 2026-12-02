import type { MediaAsset } from '../../content/home/media'

/** A captured poster as a responsive, lazily loaded picture (AVIF, then WebP; 640px copies for narrow screens). */
export function Poster({ asset, alt, sizes, priority = false, className }: {
  asset: MediaAsset
  alt: string
  sizes: string
  priority?: boolean
  className?: string
}) {
  const p = asset.poster
  const set = (small: string | undefined, large: string) => (small ? `${small} 640w, ${large} ${asset.width}w` : large)
  return (
    <picture>
      {p.avif ? <source type="image/avif" srcSet={set(p.avifSmall, p.avif)} sizes={sizes} /> : null}
      <source type="image/webp" srcSet={set(p.webpSmall, p.webp)} sizes={sizes} />
      <img src={p.webp} alt={alt} width={asset.width} height={asset.height} loading={priority ? 'eager' : 'lazy'} decoding="async" className={className} />
    </picture>
  )
}
