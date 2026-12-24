export interface News {
  id: string
  title: string
  content: string
  urls: string // JSON array string, format: ["text|||link", ...]
  image_url: string
  created_at: string
  updated_at: string
}

export interface Course {
  id: string
  title: string
  teacher: string
  location: string
  price: number
  start_date: string
  end_date: string
  capacity: number
  accepted_count?: number // 正取人數，公開課程 API 提供
  waitlisted_count?: number // 候補筆數，公開課程 API 提供；大於 0 時新報名一律候補
  active: number
  description: string
  urls: string // JSON array string
  image_url: string
  created_at: string
  updated_at: string
}

export interface Member {
  id: string
  name: string
  introduction: string
  tags: string // JSON array string
  urls: string // JSON array string, format: ["text|||link", ...]
  image_url: string
  sort_order: number
  created_at: string
  updated_at: string
}

export interface PhotoAlbum {
  id: string
  title: string
  url: string
  image_url: string
  created_at: string
  updated_at: string
}

export interface Registration {
  id: string
  course_id: string
  course_title?: string
  name: string
  email: string
  phone: string
  participants: number
  total_fee: number
  checked_in: number
  paid: number
  status: 'accepted' | 'waitlisted'
  confirmation_sent_at: string | null // NULL = 確認信還沒寄
  reminder_sent_at: string | null // NULL = 提醒信還沒寄
  created_at: string
}

// 公開列表只有摘要，沒有整篇內文
export interface ArticleSummary {
  id: string
  title: string
  category: string
  author: string
  image_url: string
  published_at: string
  excerpt: string
}

export type Article = Omit<ArticleSummary, 'excerpt'> & { content: string }

export interface AdminArticle extends Omit<Article, 'published_at'> {
  published: number // 1 = 上架中
  published_at: string | null // NULL = 從沒上架過
  created_at: string
  updated_at: string
}

export interface AdminStats {
  news: number
  courses: number
  members: number
  registrations: number
}
