import routesData from './routes.json'
import guidesData from './guides.json'
import legalData from './legal.json'
import toolContentData from './tool-content.json'
import type { ToolId } from '../types'

export interface SeoHowTo {
  name: string
  steps: string[]
}

export interface SeoFaq {
  q: string
  a: string
}

export interface SeoSection {
  heading: string
  paragraphs?: string[]
  list?: string[]
  ordered?: boolean
}

export type SeoPageType = 'tool' | 'guide' | 'guides-index' | 'legal' | 'editorial'

export interface SeoCta {
  label: string
  href?: string
  note?: string
}

export interface SeoRoute {
  path: string
  type?: SeoPageType
  tool: ToolId
  convertType?: string
  toolLink?: string
  date?: string
  /** ISO date shown as "Last updated" on policy pages. */
  updated?: string
  title: string
  description: string
  h1: string
  intro: string
  /** Optional: pages without a keyword list must not break metadata generation. */
  keywords?: string[]
  howTo?: SeoHowTo
  sections?: SeoSection[]
  faq?: SeoFaq[]
  cta?: SeoCta
  /** Razorpay Payment Button id (renders the hosted support button). */
  razorpayButtonId?: string
  related: string[]
  priority?: number
  changefreq?: string
}

export const SITE_URL = 'https://slicepdf.site'
export const SITE_NAME = 'Slice PDF'
export const GUIDES_PATH = '/guides'
/** Date content on this site was last substantively reviewed. Used for schema. */
export const CONTENT_DATE = '2026-09-29'
/** Contact shown on policy pages. */
export const SITE_CONTACT = 'slice.pdf.india@gmail.com'
/** Operator identity, as confirmed by the owner (individual/sole proprietor). */
export const LEGAL_OPERATOR = 'CH. Likhith Kumar, trading as "Slice PDF Studio"'

interface ToolContent {
  guide?: string
  sections?: SeoSection[]
}

const toolContent = toolContentData as Record<string, ToolContent>

/**
 * Tool landing pages keep their metadata in routes.json but take their long-form
 * body content (and an optional cross-link to a matching guide) from
 * tool-content.json, so the two concerns stay easy to edit independently.
 */
function withToolContent(route: SeoRoute): SeoRoute {
  const extra = toolContent[route.path]
  if (!extra) return route
  const sections = [...(route.sections ?? []), ...(extra.sections ?? [])]
  const related =
    extra.guide && !route.related.includes(extra.guide)
      ? [...route.related, extra.guide]
      : route.related
  return { ...route, sections, related }
}

export const routes = [
  ...(routesData as SeoRoute[]),
  ...(guidesData as SeoRoute[]),
  ...(legalData as SeoRoute[]),
].map(withToolContent)

const HOME = routes.find((r) => r.path === '/') as SeoRoute

function normalize(pathname: string): string {
  if (!pathname) return '/'
  let path = pathname.split('?')[0].split('#')[0]
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1)
  return path || '/'
}

export function routeByPath(pathname: string): SeoRoute {
  const path = normalize(pathname)
  return routes.find((r) => r.path === path) ?? HOME
}

export function pathForTool(tool: ToolId): string {
  return routes.find((r) => r.tool === tool)?.path ?? '/'
}

export function canonicalFor(route: SeoRoute): string {
  return `${SITE_URL}${route.path === '/' ? '/' : route.path}`
}

/**
 * Per-page social card. Generated at build time by scripts/prerender.mjs into
 * dist/og<path>.png, so every page shares the page's own headline in link
 * previews instead of one generic site-wide image.
 */
export function ogImageFor(route: SeoRoute): string {
  return `${SITE_URL}/og${route.path === '/' ? '/home' : route.path}.png`
}

/** Formats an ISO date (YYYY-MM-DD) for visible on-page display. */
export function formatDate(iso?: string): string {
  if (!iso) return ''
  const d = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export function pageType(route: SeoRoute): SeoPageType {
  return route.type ?? 'tool'
}

export const guideRoutes = routes.filter((r) => r.type === 'guide')

export { HOME }
