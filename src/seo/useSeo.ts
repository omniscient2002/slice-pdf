import { useEffect } from 'react'
import { SITE_URL, SITE_NAME, GUIDES_PATH, CONTENT_DATE, canonicalFor, ogImageFor, pageType, type SeoRoute } from './routes'

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

function removeMeta(attr: 'name' | 'property', key: string) {
  document.head.querySelector(`meta[${attr}="${key}"]`)?.remove()
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', rel)
    document.head.appendChild(el)
  }
  el.setAttribute('href', href)
}

function buildJsonLd(route: SeoRoute) {
  const url = canonicalFor(route)
  const type = pageType(route)
  const isHome = route.path === '/'
  const isGuidesIndex = type === 'guides-index'

  const crumbs = [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` }]
  if (type === 'guide' || isGuidesIndex) {
    crumbs.push({ '@type': 'ListItem', position: 2, name: 'Guides', item: `${SITE_URL}${GUIDES_PATH}` })
  }
  if (!isHome && !isGuidesIndex) {
    crumbs.push({ '@type': 'ListItem', position: crumbs.length + 1, name: route.h1, item: url })
  }

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'WebApplication',
      '@id': `${SITE_URL}/#app`,
      name: SITE_NAME,
      url: SITE_URL,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript',
      description: route.description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      publisher: { '@id': `${SITE_URL}/#org` }
    },
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#org`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/icon-512.png`,
      email: 'slice.pdf.india@gmail.com'
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: crumbs
    }
  ]

  if (isHome) {
    graph.push({
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      publisher: { '@id': `${SITE_URL}/#org` }
    })
  } else if (type === 'legal') {
    graph.push({
      '@type': 'WebPage',
      '@id': `${url}#webpage`,
      url,
      name: route.title,
      description: route.description,
      datePublished: route.updated ?? '2026-09-21',
      dateModified: route.updated ?? '2026-09-21',
      publisher: { '@id': `${SITE_URL}/#org` }
    })
  } else {
    if (route.howTo) {
      graph.push({
        '@type': 'HowTo',
        '@id': `${url}#howto`,
        name: route.howTo.name,
        step: route.howTo.steps.map((step, i) => ({
          '@type': 'HowToStep',
          position: i + 1,
          text: step
        }))
      })
    }
    if (route.faq && route.faq.length > 0) {
      graph.push({
        '@type': 'FAQPage',
        '@id': `${url}#faq`,
        mainEntity: route.faq.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a }
        }))
      })
    }
  }

  if (type === 'guide' || type === 'editorial') {
    graph.push({
      '@type': 'Article',
      '@id': `${url}#article`,
      headline: route.h1,
      description: route.description,
      datePublished: route.date ?? CONTENT_DATE,
      dateModified: route.updated ?? route.date ?? CONTENT_DATE,
      mainEntityOfPage: url,
      author: { '@id': `${SITE_URL}/#org` },
      publisher: { '@id': `${SITE_URL}/#org` },
      ...(route.keywords?.length ? { about: route.keywords } : {})
    })
  }

  return { '@context': 'https://schema.org', '@graph': graph }
}

/**
 * Applies per-route document metadata (title, description, canonical, Open Graph,
 * Twitter cards and JSON-LD). Also used by the prerender step so the static HTML
 * contains the same tags search engines and social platforms read.
 */
export function useSeo(route: SeoRoute) {
  useEffect(() => {
    const url = canonicalFor(route)
    const image = ogImageFor(route)
    const type = pageType(route)

    document.title = route.title
    upsertMeta('name', 'description', route.description)
    upsertMeta('name', 'robots', 'index, follow, max-image-preview:large')
    // `keywords` is optional on the type; a page without it must not crash the
    // whole page (it previously threw on .join and took the render down).
    if (route.keywords?.length) {
      upsertMeta('name', 'keywords', route.keywords.join(', '))
    } else {
      removeMeta('name', 'keywords')
    }

    upsertLink('canonical', url)

    upsertMeta('property', 'og:site_name', SITE_NAME)
    upsertMeta('property', 'og:type', type === 'guide' ? 'article' : 'website')
    upsertMeta('property', 'og:title', route.title)
    upsertMeta('property', 'og:description', route.description)
    upsertMeta('property', 'og:url', url)
    upsertMeta('property', 'og:image', image)
    upsertMeta('property', 'og:image:alt', `${route.h1} — ${SITE_NAME}`)
    upsertMeta('property', 'og:image:width', '1200')
    upsertMeta('property', 'og:image:height', '630')
    upsertMeta('property', 'og:locale', 'en_US')

    // Article dates only make sense on guides; declaring them elsewhere would be
    // structured data that the page does not actually show.
    if (type === 'guide' && route.date) {
      upsertMeta('property', 'article:published_time', route.date)
      upsertMeta('property', 'article:modified_time', route.date)
    } else {
      removeMeta('property', 'article:published_time')
      removeMeta('property', 'article:modified_time')
    }

    upsertMeta('name', 'twitter:card', 'summary_large_image')
    upsertMeta('name', 'twitter:title', route.title)
    upsertMeta('name', 'twitter:description', route.description)
    upsertMeta('name', 'twitter:image', image)
    upsertMeta('name', 'twitter:image:alt', `${route.h1} — ${SITE_NAME}`)

    let script = document.getElementById('seo-jsonld') as HTMLScriptElement | null
    if (!script) {
      script = document.createElement('script')
      script.id = 'seo-jsonld'
      script.type = 'application/ld+json'
      document.head.appendChild(script)
    }
    script.textContent = JSON.stringify(buildJsonLd(route))
  }, [route])
}
