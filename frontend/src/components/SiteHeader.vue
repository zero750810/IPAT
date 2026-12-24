<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const isNavOpen = ref(false)
const route = useRoute()
// 換頁後自動收起手機選單
watch(() => route.fullPath, () => { isNavOpen.value = false })
</script>

<template>
  <header class="site-header">
    <div class="container site-header-in">
      <RouterLink to="/" class="site-brand">
        <img src="/img/logogif.gif" alt="IPAT Logo" width="52" height="52">
        <span>國際遊戲協會台灣分會</span>
      </RouterLink>
      <button
        type="button"
        class="site-nav-toggle d-md-none"
        :aria-expanded="isNavOpen"
        aria-controls="siteNav"
        aria-label="選單"
        @click="isNavOpen = !isNavOpen"
      >
        <i class="bi" :class="isNavOpen ? 'bi-x-lg' : 'bi-list'" aria-hidden="true"></i>
      </button>
      <nav id="siteNav" class="site-nav" :class="{ 'is-open': isNavOpen }" aria-label="主選單">
        <RouterLink class="nav-link" to="/">首頁</RouterLink>
        <RouterLink class="nav-link" to="/about">關於我們</RouterLink>
        <RouterLink class="nav-link" to="/members">成員介紹</RouterLink>
        <RouterLink class="nav-link" to="/news">最新消息</RouterLink>
        <RouterLink class="nav-link" to="/courses">課程介紹</RouterLink>
        <RouterLink class="nav-link" to="/articles">文章專區</RouterLink>
        <RouterLink class="nav-link" to="/contact">聯絡我們</RouterLink>
      </nav>
    </div>
  </header>
</template>
