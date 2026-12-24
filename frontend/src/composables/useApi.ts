import { ref, type Ref } from 'vue'
import type { News, Course, Member, PhotoAlbum, AdminStats, ArticleSummary, Article, AdminArticle } from '../types'
import type { ArticleForm } from '../utils/article-backup'
import { prepareImage } from '../utils/image'

export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly currentPrice?: number

  constructor(message: string, status: number, code?: string, currentPrice?: number) {
    super(message)
    this.status = status
    this.code = code
    this.currentPrice = currentPrice
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = localStorage.getItem('admin_token')
  const headers: Record<string, string> = {
    ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options?.headers as Record<string, string>),
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const res = await fetch(path, { ...options, headers }).catch(() => {
    throw new Error('連不上網路，請檢查連線再試一次')
  })
  if (res.status === 401 && path.startsWith('/api/admin/') && path !== '/api/admin/login') {
    // token 失效或帳號已被刪除：清掉登入狀態，回登入頁
    localStorage.removeItem('admin_token')
    window.location.assign('/admin/login')
  }
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: '請求失敗' })) as {
      error?: string
      code?: string
      current_price?: number
    }
    throw new ApiError(
      error.error || `HTTP ${res.status}`,
      res.status,
      error.code,
      error.current_price,
    )
  }
  return res.json()
}

// Public API
// 公開資料快取：同一個網址抓過就先顯示上次的資料、背景再更新（stale-while-revalidate），
// 換頁不必每次等伺服器。只在第一次（沒有快取）時顯示轉圈圈；有快取時更新失敗就沿用舊資料。
const publicCache = new Map<string, unknown>()

function useCachedList<T>() {
  const items = ref<T[]>([]) as Ref<T[]>
  const loading = ref(false)

  const load = async (path: string) => {
    const cached = publicCache.get(path) as T[] | undefined
    if (cached) items.value = cached
    loading.value = !cached
    try {
      const fresh = await request<T[]>(path)
      publicCache.set(path, fresh)
      items.value = fresh
    } catch (error) {
      if (!cached) throw error
    } finally {
      loading.value = false
    }
  }

  return { items, loading, load }
}

export function useNews() {
  const { items: news, loading, load } = useCachedList<News>()
  const fetchNews = () => load('/api/news')
  return { news, loading, fetchNews }
}

export function useCourses() {
  const { items: courses, loading, load } = useCachedList<Course>()
  const fetchCourses = (activeOnly = false) => load(`/api/courses${activeOnly ? '?active=true' : ''}`)
  return { courses, loading, fetchCourses }
}

export function useMembers() {
  const { items: members, loading, load } = useCachedList<Member>()
  const fetchMembers = () => load('/api/members')
  return { members, loading, fetchMembers }
}

export function usePhotoAlbums() {
  const { items: albums, loading, load } = useCachedList<PhotoAlbum>()
  const fetchAlbums = () => load('/api/photo-albums')
  return { albums, loading, fetchAlbums }
}

export function useArticles() {
  const { items: articles, loading, load } = useCachedList<ArticleSummary>()
  const fetchArticles = () => load('/api/articles')
  return { articles, loading, fetchArticles }
}

export const fetchArticle = (id: string) => request<Article>(`/api/articles/${encodeURIComponent(id)}`)

// Registration
export async function submitRegistration(data: {
  course_id: string
  name: string
  email?: string
  phone?: string
  participants?: number
  expected_price: number
}, turnstileToken: string) {
  return request<{ id: string; total_fee: number; status: 'accepted' | 'waitlisted'; message: string }>('/api/registrations', {
    method: 'POST',
    headers: { 'X-Turnstile-Token': turnstileToken },
    body: JSON.stringify(data),
  })
}

// Admin API
export function useAdmin() {
  const loading = ref(false)

  const login = async (username: string, password: string) => {
    const { token } = await request<{ token: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    })
    localStorage.setItem('admin_token', token)
    return token
  }

  const logout = () => {
    localStorage.removeItem('admin_token')
  }

  const isLoggedIn = () => !!localStorage.getItem('admin_token')

  const getStats = () => request<AdminStats>('/api/admin/stats')

  // Generic CRUD
  const getAll = <T>(resource: string, query = '') => request<T[]>(`/api/admin/${resource}${query}`)

  // 圖片上傳：每次回傳新網址，呼叫端把它寫進該筆資料的 image_url
  const uploadImage = async (category: 'member' | 'news' | 'course' | 'photo-album' | 'article', file: File) => {
    const form = new FormData()
    form.set('file', category === 'article' ? await prepareImage(file) : file)
    const { url } = await request<{ url: string }>(`/api/admin/upload/${category}`, { method: 'POST', body: form })
    return url
  }

  const setRegistrationStatus = (id: string, status: { checked_in?: boolean; paid?: boolean; status?: 'accepted' | 'waitlisted' }) =>
    request<{ checked_in: number; paid: number; status: 'accepted' | 'waitlisted'; accepted_count: number; capacity: number }>(`/api/admin/registrations/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify(status),
    })

  const updateRegistrationContact = (id: string, contact: { name: string; phone: string; email: string }) =>
    request<{ name: string; phone: string; email: string }>(`/api/admin/registrations/${id}/contact`, {
      method: 'PUT',
      body: JSON.stringify(contact),
    })

  const resendConfirmation =(id: string) =>
    request<{ message: string }>(`/api/admin/registrations/${id}/resend-confirmation`, { method: 'POST' })

  const sendReminders = () =>
    request<{ sent: number; failed: number; skipped: number }>('/api/admin/reminders/send', { method: 'POST' })

  const getArticle = (id: string) => request<AdminArticle>(`/api/admin/articles/${encodeURIComponent(id)}`)

  // 文章存檔。新文章由前端給編號，重送不會變成兩篇；修改要帶 base_updated_at（開始編輯時那一版），別人先存過會回 409
  const saveArticle = (
    id: string,
    data: Partial<ArticleForm> & { published: boolean; base_updated_at?: string },
  ) => data.base_updated_at
    ? request<AdminArticle>(`/api/admin/articles/${id}`, { method: 'PUT', body: JSON.stringify(data) })
    : request<AdminArticle>('/api/admin/articles', { method: 'POST', body: JSON.stringify({ ...data, id }) })

  const create = <T>(resource: string, data: Partial<T>) =>
    request<{ id: string }>(`/api/admin/${resource}`, {
      method: 'POST',
      body: JSON.stringify(data),
    })

  const update = <T>(resource: string, id: string, data: Partial<T>) =>
    request<{ message: string }>(`/api/admin/${resource}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    })

  const remove = (resource: string, id: string) =>
    request<{ message: string }>(`/api/admin/${resource}/${id}`, {
      method: 'DELETE',
    })

  return { loading, login, logout, isLoggedIn, getStats, getAll, getArticle, saveArticle, uploadImage, setRegistrationStatus, updateRegistrationContact, resendConfirmation, sendReminders, create, update, remove }
}
