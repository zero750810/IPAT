import type { Course } from '../types'

type SeatInfo = Pick<Course, 'capacity' | 'accepted_count' | 'waitlisted_count'>

// 費用顯示：0 顯示「免費」，其他「NT$ 金額」（首頁、課程頁共用）
export function formatPrice(price: number): string {
  return price === 0 ? '免費' : `NT$ ${price}`
}

// 額滿：正取已滿，或已有人在候補（新報名一律排候補，ZER-1693）
export function isCourseFull(course: SeatInfo): boolean {
  return course.capacity > 0 && ((course.accepted_count ?? 0) >= course.capacity || (course.waitlisted_count ?? 0) > 0)
}

// 名額顯示：沒上限（capacity 0）不顯示；已結束或沒有正取人數時只顯示總數
export function formatSeats(course: SeatInfo, ended = false): string {
  if (!(course.capacity > 0)) return ''
  if (ended || course.accepted_count === undefined) return `共 ${course.capacity} 名`
  const left = isCourseFull(course) ? 0 : Math.max(course.capacity - course.accepted_count, 0)
  return `剩餘 ${left} 名（共 ${course.capacity} 名）`
}
