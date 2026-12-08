import { useRoute } from 'vitepress'
import { onMounted, watch } from 'vue'

export function useOutlineScroll() {
  const route = useRoute()
  onMounted(() => {
    watch(() => route.path, (_path, _previousPath, onCleanup) => {
      const panel = document.querySelector('.VPDoc .aside-container')
      const outline = panel?.querySelector('.VPDocAsideOutline')
      if (outline) onCleanup(followOutline(panel, outline))
    }, { immediate: true, flush: 'post' })
  })
}

function followOutline(panel, outline) {
  const nav = document.querySelector('.VPNav')
  const curtain = panel.parentElement.querySelector('.aside-curtain')
  let previousLink
  let frame = 0

  function sync() {
    if (!panel.clientHeight) return

    const link = window.scrollY < 1 ? null : outline.querySelector('.outline-link.active')
    // VitePress reapplies .active even within the same section. Keep manual scrolling there.
    if (link === previousLink) return
    previousLink = link

    if (!link || link === outline.querySelector('.outline-link')) {
      panel.scrollTop = 0
      return
    }

    const bounds = panel.getBoundingClientRect()
    const top = Math.max(bounds.top, nav?.getBoundingClientRect().bottom ?? bounds.top)
    const bottom = Math.min(bounds.bottom, curtain?.getBoundingClientRect().top ?? bounds.bottom)
    const row = link.getBoundingClientRect()
    if (row.top < top) panel.scrollTop += row.top - top
    else if (row.bottom > bottom) panel.scrollTop += row.bottom - bottom
  }

  function restore() {
    previousLink = undefined
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(sync)
  }

  function onPageScroll() {
    // Above the first heading there may be no active-link mutation when we reach the top.
    if (window.scrollY < 1) {
      previousLink = null
      panel.scrollTop = 0
    }
  }

  const observer = new MutationObserver(sync)
  observer.observe(outline, { subtree: true, childList: true, attributeFilter: ['class'] })
  window.addEventListener('scroll', onPageScroll, { passive: true })
  window.addEventListener('popstate', restore)
  window.addEventListener('pageshow', restore)
  restore()

  return () => {
    observer.disconnect()
    cancelAnimationFrame(frame)
    window.removeEventListener('scroll', onPageScroll)
    window.removeEventListener('popstate', restore)
    window.removeEventListener('pageshow', restore)
  }
}
