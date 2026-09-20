import routesData from './routes.json'
import guidesData from './guides.json'
import legalData from './legal.json'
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

export type SeoPageType = 'tool' | 'guide' | 'guides-index' | 'legal'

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
  keywords: string[]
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
/** Contact shown on policy pages. */
export const SITE_CONTACT = 'slice.pdf.india@gmail.com'
/** Operator identity, as confirmed by the owner (individual/sole proprietor). */
export const LEGAL_OPERATOR = 'CH. Likhith Kumar, trading as "Slice PDF Studio"'

export const routes = [
  ...(routesData as SeoRoute[]),
  ...(guidesData as SeoRoute[]),
  ...(legalData as SeoRoute[]),
]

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

export function pageType(route: SeoRoute): SeoPageType {
  return route.type ?? 'tool'
}

export const guideRoutes = routes.filter((r) => r.type === 'guide')

export { HOME }
