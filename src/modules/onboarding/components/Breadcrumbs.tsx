import { Fragment } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";

export interface Crumb {
  label: string;
  /** Left out on a last crumb that names the page you are on. */
  to?: string;
}

/**
 * The way back from a detail page, as a trail of links ("Airports ›"). When the last crumb is a link too, the trail ends
 * in a chevron and leads into the page title set beside it, so the page's name is shown once; a last crumb without
 * `to` is the current page, in plain text. Meant to replace BackButton page by page.
 */
/** Text and chevron sizes: `sm` for a trail above a title, `md` for one that leads into a title beside it. */
const SIZES = {
  sm: { text: "text-sm", chevron: "h-3.5 w-3.5" },
  md: { text: "text-base", chevron: "h-4 w-4" },
};

const Breadcrumbs = ({ items, size = "sm", className = "" }: { items: Crumb[]; size?: keyof typeof SIZES; className?: string }) => (
  <nav aria-label="Breadcrumb" className={className}>
    <ol className={`flex flex-wrap items-center gap-1 ${SIZES[size].text}`}>
      {items.map((item, index) => {
        const last = index === items.length - 1;
        return (
          <Fragment key={`${index}-${item.label}`}>
            <li className="min-w-0">
              {item.to ? (
                <Link
                  to={item.to}
                  className="-ml-1.5 rounded-md px-1.5 py-0.5 font-medium !text-brand-600 transition-colors hover:bg-brand-50 hover:!text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
                >
                  {item.label}
                </Link>
              ) : (
                <span aria-current={last ? "page" : undefined} className="font-medium text-slate-800">
                  {item.label}
                </span>
              )}
            </li>
            {(!last || item.to) && (
              <li aria-hidden="true" className="text-slate-400">
                <ChevronRight className={SIZES[size].chevron} />
              </li>
            )}
          </Fragment>
        );
      })}
    </ol>
  </nav>
);

export default Breadcrumbs;
