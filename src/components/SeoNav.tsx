import { routes, GUIDES_PATH, pageType, type SeoRoute } from '../seo/routes'

interface Crumb {
  name: string
  href: string
}

/**
 * Visible breadcrumb trail. Mirrors the BreadcrumbList JSON-LD emitted by
 * useSeo so the structured data always matches what a user (and Google) can see.
 */
export function Breadcrumbs({ route }: { route: SeoRoute }) {
  if (route.path === '/') return null

  const type = pageType(route)
  const crumbs: Crumb[] = [{ name: 'Home', href: '/' }]

  if (type === 'guide' || type === 'guides-index') {
    crumbs.push({ name: 'Guides', href: GUIDES_PATH })
  }
  if (type !== 'guides-index') {
    crumbs.push({ name: route.h1, href: route.path })
  }

  return (
    <nav className="seo-breadcrumbs" aria-label="Breadcrumb">
      <ol>
        {crumbs.map((crumb, i) => {
          const isLast = i === crumbs.length - 1
          return (
            <li key={crumb.href}>
              {isLast ? (
                <span aria-current="page">{crumb.name}</span>
              ) : (
                <a href={crumb.href}>{crumb.name}</a>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

export function RelatedLinks({ route }: { route: SeoRoute }) {
  const related = route.related
    .map((path) => routes.find((r) => r.path === path))
    .filter((r): r is SeoRoute => Boolean(r))

  if (related.length === 0) return null

  return (
    <nav className="seo-related" aria-label="Related pages">
      <h2 className="seo-heading">Related PDF tools and guides</h2>
      <ul>
        {related.map((r) => (
          <li key={r.path}>
            <a href={r.path}>{r.h1}</a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export function SiteFooter() {
  const toolRoutes = routes.filter((r) => r.type !== 'legal')
  const legalRoutes = routes.filter((r) => r.type === 'legal')
  const legalLabels: Record<string, string> = {
    '/terms': 'Terms',
    '/privacy': 'Privacy',
    '/refund': 'Refunds',
    '/cancellation': 'Cancellation',
    '/support': 'Support Slice PDF',
  }

  return (
    <footer className="seoFooter">
      <div className="seoFooter-inner">
        <nav aria-label="All PDF tools and guides">
          <h2 className="seoFooter-title">All Slice PDF tools and guides</h2>
          <ul>
            {toolRoutes.map((r) => (
              <li key={r.path}>
                <a href={r.path}>{r.path === '/' ? 'All PDF tools' : r.h1}</a>
              </li>
            ))}
          </ul>
        </nav>

        <nav className="seoFooter-legal" aria-label="Policies and support">
          <h2 className="seoFooter-title">Policies &amp; support</h2>
          <ul>
            {legalRoutes.map((r) => (
              <li key={r.path}>
                <a href={r.path}>{legalLabels[r.path] ?? r.h1}</a>
              </li>
            ))}
          </ul>
          <p className="seoFooter-note">
            Slice PDF processes your files locally in your browser — they are never uploaded to us.
          </p>
        </nav>
      </div>
    </footer>
  )
}
