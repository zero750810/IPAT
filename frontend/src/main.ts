import { createApp } from 'vue'
import App from './App.vue'
import router, { prefetchPublicViews } from './router'
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import 'bootstrap/dist/js/bootstrap.bundle.min.js'
import './assets/main.css'
import './assets/site.css'

createApp(App).use(router).mount('#app')

router.isReady().then(() => {
  if (location.pathname.startsWith('/admin')) return
  if ('requestIdleCallback' in window) window.requestIdleCallback(prefetchPublicViews, { timeout: 3000 })
  else setTimeout(prefetchPublicViews, 1500)
})
