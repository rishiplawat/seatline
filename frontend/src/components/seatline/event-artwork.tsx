import { artworkFor } from '@/lib/seatline/presentation'
import { cn } from '@/lib/utils'

type EventArtworkProps = {
  artworkKey: string
  className?: string
  imgClassName?: string
  priority?: boolean
}

export function EventArtwork({
  artworkKey,
  className,
  imgClassName,
  priority,
}: EventArtworkProps) {
  const art = artworkFor(artworkKey)
  return (
    <div className={cn('relative overflow-hidden bg-ink', className)}>
      <img
        src={art.src}
        alt={art.alt}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        decoding="async"
        style={{ objectPosition: art.focus }}
        className={cn('absolute inset-0 size-full object-cover', imgClassName)}
      />
    </div>
  )
}
