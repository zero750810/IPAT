import type { Course } from '../types'

// 費用顯示：0 顯示「免費」，其他「NT$ 金額」（首頁、課程頁共用）
export function formatPrice(price: number): string {
  return price === 0 ? '免費' : `NT$ ${price}`
}

// 名額顯示：沒上限（capacity 0）不顯示；沒有正取人數時只顯示總數
export function formatSeats(course: Pick<Course, 'capacity' | 'accepted_count'>): string {
  if (!(course.capacity > 0)) return ''
  if (course.accepted_count === undefined) return `共 ${course.capacity} 名`
  const left = Math.max(course.capacity - course.accepted_count, 0)
  return `剩餘 ${left} 名（共 ${course.capacity} 名）`
}
