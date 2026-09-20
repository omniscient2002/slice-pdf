import { describe, it, expect } from 'vitest'
import { routes, routeByPath, pathForTool, canonicalFor } from './routes'

describe('seo routes', () => {
  it('has unique paths and titles', () => {
    const paths = routes.map((r) => r.path)
    const titles = routes.map((r) => r.title)
    expect(new Set(paths).size).toBe(paths.length)
    expect(new Set(titles).size).toBe(titles.length)
  })

  it('maps a path to its route', () => {
    expect(routeByPath('/merge-pdf').tool).toBe('merge')
    expect(routeByPath('/merge-pdf/').tool).toBe('merge')
    expect(routeByPath('/pdf-to-excel').convertType).toBe('pdf_to_excel')
    expect(routeByPath('/does-not-exist').path).toBe('/')
  })

  it('resolves the canonical URL for a route', () => {
    expect(canonicalFor(routeByPath('/merge-pdf'))).toBe('https://slicepdf.site/merge-pdf')
    expect(canonicalFor(routeByPath('/'))).toBe('https://slicepdf.site/')
  })

  it('maps a tool to its default path', () => {
    expect(pathForTool('convert')).toBe('/pdf-converter')
    expect(pathForTool('split')).toBe('/split-pdf')
    expect(pathForTool('dashboard')).toBe('/')
  })

  it('only references real routes from related links', () => {
    const paths = new Set(routes.map((r) => r.path))
    for (const route of routes) {
      for (const related of route.related) {
        expect(paths.has(related), `${route.path} -> ${related}`).toBe(true)
      }
    }
  })
})
