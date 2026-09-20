import { SITE_CONTACT, type SeoRoute } from '../seo/routes'
import { RelatedLinks, SiteFooter } from './SeoNav'
import { RazorpayButton } from './RazorpayButton'

function slugify(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
}

function formatDate(iso?: string): string {
  if (!iso) return ''
  const d = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

/** Shared layout for the policy pages (Terms, Privacy, Refund, Cancellation, Support). */
export function LegalView({ route }: { route: SeoRoute }) {
  const sections = route.sections ?? []
  const updated = formatDate(route.updated)

  return (
    <article className="seoContent legalContent" id="seo-content" aria-labelledby="seo-title">
      <div className="seoContent-inner">
        <h1 id="seo-title" className="seo-title">{route.h1}</h1>
        {updated && <p className="legal-updated">Last updated: {updated}</p>}
        <p className="seo-intro">{route.intro}</p>

        {sections.length > 0 && (
          <nav className="legal-toc" aria-label="On this page">
            <h2 className="legal-toc-title">On this page</h2>
            <ol>
              {sections.map((section, i) => (
                <li key={i}>
                  <a href={`#${slugify(section.heading)}`}>{section.heading}</a>
                </li>
              ))}
            </ol>
          </nav>
        )}

        {sections.map((section, i) => (
          <section key={i} className="guide-section" id={slugify(section.heading)}>
            <h2 className="seo-heading">{section.heading}</h2>
            {section.paragraphs?.map((p, j) => (
              <p key={j} className="guide-paragraph">{p}</p>
            ))}
            {section.list && (
              <ul className="guide-list">
                {section.list.map((item, j) => <li key={j}>{item}</li>)}
              </ul>
            )}
          </section>
        ))}

        {route.cta && (
          <div className="legal-cta">
            {route.razorpayButtonId ? (
              <>
                <p className="legal-cta-note">{route.cta.label}</p>
                <RazorpayButton buttonId={route.razorpayButtonId} />
              </>
            ) : route.cta.href ? (
              <a className="guide-cta" href={route.cta.href}>{route.cta.label}</a>
            ) : (
              <>
                {route.cta.note && <p className="legal-cta-note">{route.cta.note}</p>}
                <a className="guide-cta" href={`mailto:${SITE_CONTACT}?subject=Support%20Slice%20PDF`}>
                  Email us to support Slice PDF
                </a>
              </>
            )}
          </div>
        )}

        <div className="legal-contact">
          <h2 className="seo-heading">Contact</h2>
          <p className="guide-paragraph">
            Questions about this page? Email{' '}
            <a href={`mailto:${SITE_CONTACT}`}>{SITE_CONTACT}</a>.
          </p>
        </div>

        <RelatedLinks route={route} />
      </div>

      <SiteFooter />
    </article>
  )
}
