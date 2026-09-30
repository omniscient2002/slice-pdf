import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { routes } from '../seo/routes'

/**
 * Rewrites legacy hash URLs onto their canonical path.
 *
 * Old links went out as `/#/merge`. Those still have to land on `/merge-pdf`,
 * and only one URL form should ever be in circulation — a duplicate that
 * differs only by its hash is the sort of thing that splits analytics and lets
 * two versions of a page compete in search.
 *
 * `replace` rather than `push`: the hash URL should leave no history entry, so
 * Back does not walk the user into it again.
 */
export function useLegacyHashRedirect(): void {
  const { hash, pathname } = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (!hash || hash === '#' || hash === '#/') return
    const tool = hash.replace(/^#\/?/, '').split('/')[0]
    const legacy = routes.find((r) => r.tool === tool)
    if (legacy && legacy.path !== pathname) {
      navigate(legacy.path, { replace: true })
    }
  }, [hash, pathname, navigate])
}
