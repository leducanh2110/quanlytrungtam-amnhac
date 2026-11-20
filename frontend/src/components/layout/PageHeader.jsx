export default function PageHeader({ eyebrow, title, description, actions, children, className = '' }) {
  return <header className={`flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-6 mb-7 ${className}`}>
    <div className="min-w-0">{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1 className="page-heading">{title}</h1>{description && <p className="page-intro">{description}</p>}{children}</div>
    {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
  </header>;
}
