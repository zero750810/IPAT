import { createRouter, createWebHistory } from 'vue-router'

// 公開頁面：換頁時才下載；第一頁載入後、瀏覽器閒置時先預先下載，第一次點進去就不用等
const publicViews = {
  HomeView: () => import('../views/HomeView.vue'),
  AboutView: () => import('../views/AboutView.vue'),
  MembersView: () => import('../views/MembersView.vue'),
  NewsView: () => import('../views/NewsView.vue'),
  CoursesView: () => import('../views/CoursesView.vue'),
  ArticlesView: () => import('../views/ArticlesView.vue'),
  ArticleView: () => import('../views/ArticleView.vue'),
  ContactView: () => import('../views/ContactView.vue'),
}

export function prefetchPublicViews() {
  for (const load of Object.values(publicViews)) load().catch(() => {})
}

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: '/', component: publicViews.HomeView },
    { path: '/about', component: publicViews.AboutView },
    { path: '/members', component: publicViews.MembersView },
    { path: '/news', component: publicViews.NewsView },
    { path: '/courses', component: publicViews.CoursesView },
    { path: '/articles', component: publicViews.ArticlesView },
    { path: '/articles/:id', component: publicViews.ArticleView, props: true },
    { path: '/contact', component: publicViews.ContactView },
    { path: '/admin/login', component: () => import('../views/admin/LoginView.vue') },
    {
      path: '/admin',
      component: () => import('../views/admin/AdminLayout.vue'),
      beforeEnter: () => {
        if (!localStorage.getItem('admin_token')) return '/admin/login'
      },
      children: [
        { path: '', component: () => import('../views/admin/DashboardView.vue') },
        { path: 'news', component: () => import('../views/admin/NewsManage.vue') },
        { path: 'articles', component: () => import('../views/admin/ArticlesManage.vue') },
        // 新文章一開始就有自己的編號，暫存與重送都認這個編號
        { path: 'articles/new', redirect: () => ({ path: `/admin/articles/${crypto.randomUUID()}`, query: { new: '1' } }) },
        { path: 'articles/:id', component: () => import('../views/admin/ArticleEdit.vue'), props: true },
        { path: 'courses', component: () => import('../views/admin/CoursesManage.vue') },
        { path: 'members', component: () => import('../views/admin/MembersManage.vue') },
        { path: 'photo-albums', component: () => import('../views/admin/PhotoAlbumsManage.vue') },
        { path: 'registrations', component: () => import('../views/admin/RegistrationsManage.vue') },
        { path: 'password', component: () => import('../views/admin/PasswordChange.vue') },
      ],
    },
  ],
})

export default router
