import type { AdminArticle } from '../types'

// 文章還沒存進伺服器的內容，先留在這台裝置：關掉分頁、登入過期、斷網都接得回來。
// 每篇一份，用文章編號分開，新文章也一樣（編號在按「新增文章」時就產生）。
export type ArticleForm = Pick<AdminArticle, 'title' | 'category' | 'author' | 'content' | 'image_url'>
export type ArticleBackup = { form: ArticleForm; base: string } // base：從哪一版開始改的，空字串 = 新文章

const PREFIX = 'ipat_article_'

export function readBackup(id: string): ArticleBackup | null {
  try {
    const backup = JSON.parse(localStorage.getItem(PREFIX + id) ?? 'null')
    return typeof backup?.form?.content === 'string' ? backup : null
  } catch {
    return null
  }
}

// 空間滿了或被瀏覽器擋掉時回 false，畫面不能說已經留著
export function writeBackup(id: string, backup: ArticleBackup): boolean {
  try {
    localStorage.setItem(PREFIX + id, JSON.stringify(backup))
    return true
  } catch {
    return false
  }
}

export function removeBackup(id: string) {
  localStorage.removeItem(PREFIX + id)
}

export function listBackups(): Array<{ id: string; title: string }> {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(PREFIX))
    .map((key) => key.slice(PREFIX.length))
    .flatMap((id) => {
      const backup = readBackup(id)
      return backup ? [{ id, title: backup.form.title }] : []
    })
}
