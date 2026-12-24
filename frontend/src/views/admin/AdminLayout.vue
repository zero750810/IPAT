<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAdmin } from '../../composables/useApi'

const router = useRouter()
const route = useRoute()
const { logout } = useAdmin()

const handleLogout = () => {
  logout()
  router.push('/admin/login')
}

// 手機寬度側欄預設收起，按選單鈕才展開；換頁後自動收起
const menuOpen = ref(false)
watch(() => route.path, () => { menuOpen.value = false })

const navItems = [
  { label: '儀表板', path: '/admin', icon: 'bi-speedometer2' },
  { label: '最新消息', path: '/admin/news', icon: 'bi-newspaper' },
  { label: '文章專區', path: '/admin/articles', icon: 'bi-journal-text' },
  { label: '課程管理', path: '/admin/courses', icon: 'bi-book' },
  { label: '成員管理', path: '/admin/members', icon: 'bi-people' },
  { label: '活動花絮', path: '/admin/photo-albums', icon: 'bi-images' },
  { label: '報名管理', path: '/admin/registrations', icon: 'bi-clipboard-check' },
  { label: '變更密碼', path: '/admin/password', icon: 'bi-key' },
]
</script>

<template>
  <div class="d-flex flex-column vh-100">
    <nav class="navbar navbar-dark bg-dark px-3">
      <div class="d-flex align-items-center">
        <button
          class="btn btn-outline-light btn-sm me-2 d-md-none"
          type="button"
          aria-label="選單"
          :aria-expanded="menuOpen"
          @click="menuOpen = !menuOpen"
        >
          <i class="bi bi-list"></i>
        </button>
        <span class="navbar-brand mb-0 h1">IPAT 後台管理</span>
      </div>
      <button class="btn btn-outline-light btn-sm" @click="handleLogout">登出</button>
    </nav>
    <div class="d-flex flex-grow-1 overflow-hidden position-relative">
      <div v-if="menuOpen" class="admin-backdrop d-md-none" @click="menuOpen = false"></div>
      <div :class="['admin-sidebar bg-light border-end p-3', { open: menuOpen }]">
        <ul class="nav flex-column">
          <li v-for="item in navItems" :key="item.path" class="nav-item">
            <RouterLink :to="item.path" class="nav-link text-dark">
              <i :class="['bi', item.icon, 'me-2']"></i>{{ item.label }}
            </RouterLink>
          </li>
        </ul>
      </div>
      <div class="flex-grow-1 p-3 p-md-4 overflow-auto">
        <RouterView />
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin-sidebar {
  width: 220px;
  min-width: 220px;
  overflow-y: auto;
}

@media (max-width: 767.98px) {
  .admin-sidebar {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 1030;
    transform: translateX(-100%);
    transition: transform 0.2s ease;
  }
  .admin-sidebar.open {
    transform: translateX(0);
  }
  .admin-backdrop {
    position: absolute;
    inset: 0;
    z-index: 1020;
    background: rgba(0, 0, 0, 0.4);
  }
}
</style>
