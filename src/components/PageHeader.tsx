import Link from "next/link";

interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface PageHeaderProps {
  backHref: string;
  backLabel?: string;
  breadcrumbs?: BreadcrumbItem[];
  title: string;
  subtitle?: string;
}

export function PageHeader({
  backHref,
  backLabel = "Back",
  breadcrumbs = [],
  title,
  subtitle,
}: PageHeaderProps) {
  return (
    <header className="mb-6 border-b border-[#e5e7eb] pb-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Link
          href={backHref}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#e5e7eb] bg-white px-3.5 text-sm font-medium text-[#111827] transition-colors hover:bg-[#f3f4f6]"
        >
          <span aria-hidden="true">←</span>
          <span>{backLabel}</span>
        </Link>

        {breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-[#4b5563]">
            {breadcrumbs.map((crumb, idx) => (
              <span key={crumb.label} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span aria-hidden="true">/</span>}
                {crumb.href ? (
                  <Link href={crumb.href} className="hover:text-[#111827] hover:underline">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className="font-medium text-[#111827]">{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
      </div>

      <h1 className="text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1.5 text-base text-[#4b5563]">{subtitle}</p>}
    </header>
  );
}
