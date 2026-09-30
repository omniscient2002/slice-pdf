import http from 'node:http'
import path from 'node:path'
import { readFile, writeFile, mkdir, copyFile, access, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DIST = path.join(ROOT, 'dist')
const PUBLIC = path.join(ROOT, 'public')
const SITE_URL = 'https://slicepdf.site'
const PORT = 4319
// Stable fallback for pages whose content carries no explicit date. Using the
// build date here would make every tool URL's lastmod churn on each deploy,
// which Google learns to distrust.
const CONTENT_DATE = '2026-09-29'

const toolRoutes = JSON.parse(await readFile(path.join(ROOT, 'src', 'seo', 'routes.json'), 'utf8'))
const guideRoutes = JSON.parse(await readFile(path.join(ROOT, 'src', 'seo', 'guides.json'), 'utf8'))
const legalRoutes = JSON.parse(await readFile(path.join(ROOT, 'src', 'seo', 'legal.json'), 'utf8'))
const routes = [...toolRoutes, ...guideRoutes, ...legalRoutes]

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.traineddata': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
}

function typeFor(file) {
  return TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

async function exists(file) {
  try {
    await access(file)
    return true
  } catch {
    return false
  }
}

function startServer() {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://localhost:${PORT}`)
      let pathname = decodeURIComponent(url.pathname)
      if (pathname.endsWith('/')) pathname += 'index.html'
      const filePath = path.join(DIST, pathname)
      if (!filePath.startsWith(DIST)) {
        res.writeHead(403)
        res.end('Forbidden')
        return
      }
      if (await exists(filePath)) {
        const data = await readFile(filePath)
        res.writeHead(200, { 'Content-Type': typeFor(filePath) })
        res.end(data)
        return
      }
    } catch {
      // fall through to SPA fallback
    }
    const data = await readFile(path.join(DIST, 'index.html'))
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(data)
  })
  return new Promise((resolve) => server.listen(PORT, '127.0.0.1', () => resolve(server)))
}

function buildSitemap() {
  const entries = routes
    .map((r) => {
      const loc = `${SITE_URL}${r.path === '/' ? '/' : r.path}`
      const priority = (r.priority ?? 0.6).toFixed(1)
      // Prefer a real per-page content date over the build date so lastmod stays
      // meaningful (Google distrusts a sitemap where every URL changes daily).
      const lastmod = r.updated ?? r.date ?? CONTENT_DATE
      return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${r.changefreq ?? 'monthly'}</changefreq>\n    <priority>${priority}</priority>\n  </url>`
    })
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`
}

function build404() {
  const links = routes
    .filter((r) => r.path !== '/' && (r.priority ?? 0) >= 0.7)
    .slice(0, 12)
    .map((r) => `<li><a href="${r.path}">${r.h1}</a></li>`)
    .join('')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, follow" />
    <title>Page not found — Slice PDF</title>
    <style>
      :root { color-scheme: dark; }
      body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
        background: #17181F; color: #F3F1EA; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; padding: 32px; }
      .wrap { max-width: 560px; }
      h1 { font-size: 2rem; margin: 0 0 12px; }
      p { color: #b9b6ad; line-height: 1.6; }
      a { color: #F3F1EA; }
      ul { columns: 2; gap: 24px; padding-left: 20px; line-height: 1.9; }
      .cta { display: inline-block; margin-top: 16px; padding: 12px 20px; border-radius: 10px; background: #F3F1EA; color: #17181F; text-decoration: none; font-weight: 600; }
    </style>
  </head>
  <body>
    <div class="wrap">
      <h1>This page could not be found</h1>
      <p>The link may be broken or the page may have moved. Here are the PDF tools you were probably looking for:</p>
      <ul>${links}</ul>
      <a class="cta" href="/">Go to all PDF tools</a>
    </div>
  </body>
</html>
`
}

/**
 * Builds a distinct 1200x630 social card per route so link previews show the
 * page's own headline instead of one generic site-wide image. Written to
 * dist/og<path>.png and served at https://slicepdf.site/og<path>.png.
 */
async function buildOgImages(context, routes) {
  const page = await context.newPage()
  await page.setViewportSize({ width: 1200, height: 630 })

  for (const route of routes) {
    const isHome = route.path === '/'
    const isGuide = route.type === 'guide'
    const isLegal = route.type === 'legal'
    const eyebrow = isHome ? 'Slice PDF' : isGuide ? 'Guide' : isLegal ? 'Policies' : 'PDF tool'
    const headline = isHome ? 'Private PDF tools that run in your browser' : route.h1
    const subtitle = isHome
      ? 'Merge, split, compress, convert, edit, sign and OCR PDFs. Your files never leave your device.'
      : route.description
    // Keep long headlines legible instead of letting them overflow the card.
    const size = headline.length <= 42 ? 72 : headline.length <= 68 ? 58 : 46

    await page.setContent(`<!doctype html>
<html><head><meta charset="utf-8" /><style>
  * { box-sizing: border-box; }
  body { margin: 0; width: 1200px; height: 630px; background: #17181F; color: #F3F1EA;
    font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; display: flex; flex-direction: column;
    justify-content: center; padding: 80px; overflow: hidden; }
  .eyebrow { font-size: 26px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase;
    color: #8B7CF6; margin-bottom: 26px; }
  h1 { font-size: ${size}px; line-height: 1.06; margin: 0 0 26px; max-width: 1000px; letter-spacing: -2px;
    overflow: hidden; }
  p { font-size: 28px; color: #b9b6ad; margin: 0; max-width: 980px; line-height: 1.4; overflow: hidden; }
  .dots { display: flex; gap: 14px; margin-top: 44px; }
  .dot { width: 22px; height: 22px; border-radius: 50%; }
</style></head><body>
  <div class="eyebrow">${escapeHtml(eyebrow)}</div>
  <h1>${escapeHtml(headline)}</h1>
  <p>${escapeHtml(subtitle)}</p>
  <div class="dots">
    <span class="dot" style="background:#8B7CF6"></span>
    <span class="dot" style="background:#4ADE80"></span>
    <span class="dot" style="background:#FBBF24"></span>
    <span class="dot" style="background:#F87171"></span>
    <span class="dot" style="background:#60A5FA"></span>
  </div>
</body></html>`, { waitUntil: 'load' })

    const slug = isHome ? 'home' : route.path
    const target = path.join(DIST, 'og', `${slug}.png`)
    await mkdir(path.dirname(target), { recursive: true })
    await page.screenshot({ path: target })
    if (isHome) await copyFile(target, path.join(PUBLIC, 'og-image.png'))
  }

  await page.close()
}

/**
 * Inline the app stylesheets into each prerendered page so the first paint is
 * not blocked by a separate CSS request (the stylesheets are small and hashed).
 */
async function inlineStylesheets(html) {
  const linkRe = /<link[^>]*rel="stylesheet"[^>]*href="([^"]+\.css)"[^>]*>/g
  const matches = [...html.matchAll(linkRe)]
  for (const match of matches) {
    const href = match[1]
    if (!href.startsWith('/')) continue
    try {
      const css = await readFile(path.join(DIST, href), 'utf8')
      html = html.replace(match[0], `<style>${css}</style>`)
    } catch {
      // Missing file — leave the original link in place.
    }
  }
  return html
}

/**
 * Preload the body fonts used above the fold so text LCP is not delayed by the
 * font swap. Only the primary Inter weights are preloaded (kept small).
 */
async function preloadFonts(html) {
  const wanted = /^inter-latin-(400|500|600)-normal-[^/]+\.woff2$/
  let files = []
  try {
    files = await readdir(path.join(DIST, 'assets'))
  } catch {
    return html
  }
  const links = files
    .filter((f) => wanted.test(f))
    .map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/assets/${f}">`)
    .join('')
  if (!links) return html
  return html.replace('</head>', `${links}</head>`)
}

async function main() {
  if (!(await exists(path.join(DIST, 'index.html')))) {
    console.error('dist/index.html not found. Run `vite build` before prerendering.')
    process.exit(1)
  }

  const server = await startServer()
  const base = `http://127.0.0.1:${PORT}`
  const browser = await chromium.launch()
  const context = await browser.newContext({ serviceWorkers: 'block' })
  // Tell the app it is being prerendered so client-only widgets (the mascot)
  // stay out of the static HTML and do not duplicate content across pages.
  await context.addInitScript(() => { window.__PRERENDER__ = true })
  const page = await context.newPage()

  const captured = []
  for (const route of routes) {
    await page.goto(`${base}${route.path}`, { waitUntil: 'load', timeout: 60000 })
    await page.waitForSelector('#seo-content', { timeout: 30000 })
    // Let entrance animations settle so the captured markup is at its final
    // opacity/position rather than mid-transition.
    await page.waitForTimeout(1000)
    const html = (await page.content()).split(base).join('')
    const needle = route.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    if (!html.includes(needle)) {
      throw new Error(`Prerender mismatch for ${route.path}: title not found in rendered HTML`)
    }
    captured.push({ route, html })
    process.stdout.write(`  prerendered ${route.path}\n`)
  }

  await buildOgImages(context, routes)

  for (const { route, html } of captured) {
    const dir = route.path === '/' ? DIST : path.join(DIST, route.path)
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, 'index.html'), await preloadFonts(await inlineStylesheets(html)))
  }

  await writeFile(path.join(DIST, 'sitemap.xml'), buildSitemap())
  await writeFile(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`)
  await writeFile(path.join(DIST, '404.html'), build404())

  await browser.close()
  await new Promise((resolve) => server.close(resolve))

  console.log(`\nPrerendered ${captured.length} routes, wrote sitemap.xml, robots.txt, 404.html and og-image.png`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
