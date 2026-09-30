import { formatDate, type SeoRoute } from '../seo/routes'
import { Breadcrumbs, RelatedLinks, SiteFooter } from './SeoNav'

export function GuideView({ route }: { route: SeoRoute }) {
  const toolLink = route.toolLink ?? '/'
  const published = formatDate(route.date)

  return (
    <article className="seoContent guideContent" id="seo-content" aria-labelledby="seo-title">
      <div className="seoContent-inner">
        <Breadcrumbs route={route} />
        {(route.type ?? 'guide') === 'guide' && <p className="guide-eyebrow">Guide</p>}
        <h1 id="seo-title" className="seo-title">{route.h1}</h1>
        {published && <p className="guide-date">Published {published}</p>}
        <p className="seo-intro">{route.intro}</p>

        <a className="guide-cta" href={toolLink}>Open the free tool</a>

        {route.howTo && (
          <div className="guide-steps">
            <h2 className="seo-heading">{route.howTo.name}</h2>
            <ol className="seo-steps">
              {route.howTo.steps.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
        )}

        {route.sections?.map((section, i) => (
          <section key={i} className="guide-section">
            <h2 className="seo-heading">{section.heading}</h2>
            {section.paragraphs?.map((p, j) => (
              <p key={j} className="guide-paragraph">{p}</p>
            ))}
            {section.list && section.ordered && (
              <ol className="seo-steps">
                {section.list.map((item, j) => <li key={j}>{item}</li>)}
              </ol>
            )}
            {section.list && !section.ordered && (
              <ul className="guide-list">
                {section.list.map((item, j) => <li key={j}>{item}</li>)}
              </ul>
            )}
          </section>
        ))}

        {route.faq && route.faq.length > 0 && (
          <>
            <h2 className="seo-heading">Frequently asked questions</h2>
            <div className="seo-faq">
              {route.faq.map((item, i) => (
                <details key={i} className="seo-faq-item">
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </>
        )}

        <a className="guide-cta" href={toolLink}>Try it free in your browser</a>

        <RelatedLinks route={route} />
      </div>

      <SiteFooter />
    </article>
  )
}
