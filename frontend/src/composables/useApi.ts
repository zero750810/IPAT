import { ref } from 'vue'
import type { News, Course, Member, PhotoAlbum, AdminStats } from '../types'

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

  const res = await fetch(path, { ...options, headers })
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
export function useNews() {
  const news = ref<News[]>([])
  const loading = ref(false)

  const fetchNews = async () => {
    loading.value = true
    try {
      news.value = await request<News[]>('/api/news')
    } finally {
      loading.value = false
    }
  }

  return { news, loading, fetchNews }
}

export function useCourses() {
  const courses = ref<Course[]>([])
  const loading = ref(false)

  const fetchCourses = async (activeOnly = false) => {
    loading.value = true
    try {
      const query = activeOnly ? '?active=true' : ''
      courses.value = await request<Course[]>(`/api/courses${query}`)
    } finally {
      loading.value = false
    }
  }

  return { courses, loading, fetchCourses }
}

export function useMembers() {
  const members = ref<Member[]>([])
  const loading = ref(false)

  const fetchMembers = async () => {
    loading.value = true
    try {
      members.value = await request<Member[]>('/api/members')
    } finally {
      loading.value = false
    }
  }

  return { members, loading, fetchMembers }
}

export function usePhotoAlbums() {
  const albums = ref<PhotoAlbum[]>([])
  const loading = ref(false)

  const fetchAlbums = async () => {
    loading.value = true
    try {
      albums.value = await request<PhotoAlbum[]>('/api/photo-albums')
    } finally {
      loading.value = false
    }
  }

  return { albums, loading, fetchAlbums }
}

// Registration
export async function submitRegistration(data: {
  course_id: string
  name: string
  email?: string
  phone?: string
  participants?: number
  expected_price: number
}) {
  return request<{ id: string; total_fee: number; status: 'accepted' | 'waitlisted'; message: string }>('/api/registrations', {
    method: 'POST',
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
  const uploadImage = async (category: 'member' | 'news' | 'course' | 'photo-album', file: File) => {
    const form = new FormData()
    form.set('file', file)
    const { url } = await request<{ url: string }>(`/api/admin/upload/${category}`, { method: 'POST', body: form })
    return url
  }

  const setRegistrationStatus = (id: string, status: { checked_in?: boolean; paid?: boolean; status?: 'accepted' | 'waitlisted' }) =>
    request<{ checked_in: number; paid: number; status: 'accepted' | 'waitlisted'; accepted_count: number; capacity: number }>(`/api/admin/registrations/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify(status),
    })

  const resendConfirmation = (id: string) =>
    request<{ message: string }>(`/api/admin/registrations/${id}/resend-confirmation`, { method: 'POST' })

  const sendReminders = () =>
    request<{ sent: number; failed: number; skipped: number }>('/api/admin/reminders/send', { method: 'POST' })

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

  return { loading, login, logout, isLoggedIn, getStats, getAll, uploadImage, setRegistrationStatus, resendConfirmation, sendReminders, create, update, remove }
}
