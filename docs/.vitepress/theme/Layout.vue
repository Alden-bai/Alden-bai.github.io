<script setup>
import DefaultTheme from 'vitepress/theme'
import { useOutlineScroll } from './outline-scroll'

useOutlineScroll()
</script>

<template>
  <DefaultTheme.Layout>
    <template #layout-bottom>
      <footer class="nest-footer">
        <span>布吉熊的小窝</span>
        <span>一点一滴，学以致知。</span>
        <a href="https://github.com/Alden-bai/Alden-bai.github.io" target="_blank" rel="noopener noreferrer">在 GitHub 上查看 <span aria-hidden="true">↗</span></a>
      </footer>
    </template>
  </DefaultTheme.Layout>
</template>
