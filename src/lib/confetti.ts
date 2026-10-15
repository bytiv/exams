// A small canvas confetti burst for celebrations (no library: the published page is one file).
// Does nothing when the system asks for reduced motion.

type Piece = { x: number; y: number; vx: number; vy: number; size: number; rot: number; spin: number; flip: number; color: string; round: boolean }

export function confetti({ colors, count = 110, x = 0.5, y = 0.3 }: { colors: string[]; count?: number; x?: number; y?: number }) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100dvh;pointer-events:none;z-index:70'
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas.remove()
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = innerWidth * dpr
  canvas.height = innerHeight * dpr

  const pieces: Piece[] = Array.from({ length: count }, () => {
    // An upward fan, wider on small screens so it fills a phone.
    const angle = ((-90 + (Math.random() - 0.5) * 110) * Math.PI) / 180
    const speed = (0.55 + Math.random() * 0.6) * Math.min(18, innerHeight / 45)
    return {
      x: x * innerWidth,
      y: y * innerHeight,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 6 + Math.random() * 5,
      rot: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.35,
      flip: Math.random() * Math.PI,
      color: colors[Math.floor(Math.random() * colors.length)],
      round: Math.random() < 0.3,
    }
  })

  const duration = 2400
  const start = performance.now()
  let last = start
  const frame = (now: number) => {
    const elapsed = now - start
    const dt = Math.min(3, (now - last) / 16.7) // frame-rate independent, in 60 fps frames
    last = now
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    ctx.globalAlpha = elapsed < duration - 600 ? 1 : Math.max(0, (duration - elapsed) / 600)
    for (const p of pieces) {
      p.vy += 0.32 * dt
      p.vx *= 0.985 ** dt
      p.vy *= 0.985 ** dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.rot += p.spin * dt
      p.flip += 0.12 * dt
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.scale(1, Math.cos(p.flip)) // the tumbling paper look
      ctx.fillStyle = p.color
      if (p.round) {
        ctx.beginPath()
        ctx.arc(0, 0, p.size / 2.4, 0, Math.PI * 2)
        ctx.fill()
      } else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
      ctx.restore()
    }
    if (elapsed < duration) requestAnimationFrame(frame)
    else canvas.remove()
  }
  requestAnimationFrame(frame)
}
