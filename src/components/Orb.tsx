import { useMediaQuery } from '~/lib/use-media'

/**
 * The FlowCare orb: two ink discs slightly out of register. It is the brand icon and the
 * companion that sits on Today. Tension (0..1) widens the misregistration as drift grows.
 * The element keeps `view-transition-name: orb` so it travels between routes.
 *
 * `ambientSrc` is an optional video layer (for example a rendered TouchDesigner loop) that
 * sits behind the discs. It is skipped for reduced motion or reduced data, and the orb
 * renders identically with no video and no network.
 */
export function Orb({
  size = 'mini',
  tension = 0,
  className,
  ambientSrc,
}: {
  size?: 'hero' | 'mini' | 'settle'
  tension?: number
  className?: string
  ambientSrc?: string
}) {
  const t = Math.max(0, Math.min(1, tension))
  const dx = 17 + t * 13
  const dy = 13 + t * 12
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const reduceData = useMediaQuery('(prefers-reduced-data: reduce)')
  const showAmbient = Boolean(ambientSrc) && size !== 'mini' && !reduceMotion && !reduceData
  return (
    <div className={`orb orb--${size}${className ? ` ${className}` : ''}`} aria-hidden="true">
      {showAmbient ? (
        <video
          className="orb-ambient"
          src={ambientSrc}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          tabIndex={-1}
        />
      ) : null}
      <svg viewBox="0 0 200 200" focusable="false">
        {/* orbit ticks out of register */}
        <g>
          <line className="orb-tick" x1="100" y1="2" x2="100" y2="10" />
          <line className="orb-tick" x1="198" y1="100" x2="190" y2="100" />
          <line className="orb-tick" x1="100" y1="198" x2="100" y2="190" />
          <line className="orb-tick" x1="10" y1="100" x2="2" y2="100" />
          <line className="orb-tick" x1="169" y1="31" x2="163" y2="37" />
          <line className="orb-tick" x1="31" y1="169" x2="37" y2="163" />
        </g>
        <circle className="orb-ring" cx="100" cy="100" r="92" strokeDasharray="1 7" />
        <circle className="orb-disc" cx="90" cy="90" r="58" fill="var(--neel)" />
        <circle className="orb-disc" cx={90 + dx} cy={90 + dy} r="58" fill="var(--genda)" />
      </svg>
    </div>
  )
}

/** Static brand mark (same two discs, no animation, no shared transition name). */
export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <g style={{ mixBlendMode: 'var(--blend)' as never }}>
        <circle cx="26" cy="27" r="18" fill="var(--neel)" />
        <circle cx="37" cy="35" r="18" fill="var(--genda)" />
      </g>
    </svg>
  )
}
