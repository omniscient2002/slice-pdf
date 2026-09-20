import { routes } from '../seo/routes'

const LABELS: Record<string, string> = {
  '/terms': 'Terms',
  '/privacy': 'Privacy',
  '/refund': 'Refunds',
  '/cancellation': 'Cancellation',
  '/support': 'Support Slice PDF',
}

/** Inline links to the policy pages, reused on the About and Help pages. */
export function PolicyLinks() {
  const legal = routes.filter((r) => r.type === 'legal')
  return (
    <ul className="policyLinks">
      {legal.map((r) => (
        <li key={r.path}>
          <a href={r.path}>{LABELS[r.path] ?? r.h1}</a>
        </li>
      ))}
    </ul>
  )
}
