import type { Context } from 'hono'
import type { Env } from '../index'
import { ORG_NAME } from '../../../shared/association'
import { excerpt } from '../lib/article-text'
import { escapeHtml } from '../lib/mail'
import { getPublishedArticle } from './articles'

// 文章網址（/articles/:id）：回同一份前端頁面，但把標題、摘要、封面寫進 HTML，
// 貼到 LINE、Facebook 才有預覽（它們不會執行前端程式）。
export async function articlePage(c: Context<Env>): Promise<Response> {
  const origin = new URL(c.req.url).origin
  const page = await c.env.ASSETS.fetch(new Request(`${origin}/`))
  // 網址結尾多一個斜線也認得；/articles/ 是列表頁，沒有編號
  const id = new URL(c.req.url).pathname.replace(/^\/articles\/?|\/$/g, '')
  // 資料庫一時出錯也照樣給頁面，由前端顯示讀取失敗與重試
  let article: Awaited<ReturnType<typeof getPublishedArticle>> | undefined
  try {
    article = await getPublishedArticle(c.env.DB, id)
  } catch (e) {
    console.error('讀取文章預覽失敗', e)
  }

  // 內容跟首頁那份不同，不能沿用首頁檔案的 ETag
  const headers = new Headers(page.headers)
  headers.delete('ETag')
  headers.delete('Content-Length')
  headers.set('Cache-Control', 'no-cache')
  const html = await page.text()
  if (!article) return new Response(html, { status: id && article === null ? 404 : 200, headers })
  return new Response(withPreview(html, article, origin), { headers })
}

export function withPreview(
  html: string,
  article: { id: string; title: string; content: string; image_url: string },
  origin: string,
): string {
  const title = escapeHtml(article.title)
  const description = escapeHtml(excerpt(article.content, 120) || ORG_NAME)
  const image = escapeHtml(new URL(article.image_url || '/img/banner.jpg', origin).href)
  const tags = [
    `<meta name="description" content="${description}" />`,
    '<meta property="og:type" content="article" />',
    `<meta property="og:site_name" content="${escapeHtml(ORG_NAME)}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${escapeHtml(`${origin}/articles/${article.id}`)}" />`,
    `<meta property="og:image" content="${image}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
  ].join('\n    ')
  // 用函式回傳取代內容：標題裡的 $ 不會被當成取代符號
  return html
    .replace(/\s*<meta name="description"[^>]*>/, '')
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title}｜${escapeHtml(ORG_NAME)}</title>\n    ${tags}`)
}
