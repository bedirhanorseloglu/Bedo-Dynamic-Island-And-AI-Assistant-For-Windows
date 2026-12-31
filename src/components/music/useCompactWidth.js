import { useCallback, useState } from 'react'
import { compactWidth } from '../../music/compactWidth.mjs'

export function useCompactWidth() {
  const [width, setWidth] = useState(() => compactWidth(0))
  // Karaoke remounts the span on each line, even for repeated lyrics.
  const titleRef = useCallback((title) => {
    if (!title) return
    const measure = () => setWidth(compactWidth(title.offsetWidth))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(title)
    return () => observer.disconnect()
  }, [])

  return [width, titleRef]
}
