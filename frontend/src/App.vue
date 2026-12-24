<script setup lang="ts">
import { useRoute } from 'vue-router'
import { computed } from 'vue'
import SiteHeader from './components/SiteHeader.vue'
import SiteFooter from './components/SiteFooter.vue'

const route = useRoute()
const isAdmin = computed(() => route.path.startsWith('/admin'))
</script>

<template>
  <!-- 公開頁面的外觀都掛在 .site 底下（assets/site.css），後台不受影響 -->
  <div class="app-shell" :class="{ site: !isAdmin }">
    <SiteHeader v-if="!isAdmin" />
    <main>
      <RouterView />
    </main>
    <SiteFooter v-if="!isAdmin" />
  </div>
</template>
