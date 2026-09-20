import { routes, type SeoRoute } from '../seo/routes'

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
