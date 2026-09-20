import { guideRoutes } from '../seo/routes'

export function GuidesIndexView() {
  return (
    <div className="guidesIndex">
      {guideRoutes.map((guide) => (
        <a key={guide.path} className="guide-card" href={guide.path}>
          <h2>{guide.h1}</h2>
          <p>{guide.description}</p>
          <span className="guide-card-more">Read the guide</span>
        </a>
      ))}
    </div>
  )
}
