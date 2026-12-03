import Link from "next/link";

const CONTACT_EMAIL = (process.env.NEXT_PUBLIC_CONTACT_EMAIL || "").trim();

export function SiteFooter() {
  return (
    <footer className="mt-6 pt-4 border-t border-stone-200 text-center text-[13px] text-stone-700 space-y-1">
      <div className="text-xs text-stone-600">
        Academic Research Study · Anonymous &amp; Confidential
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-1 gap-y-0">
        <Link
          href="/about"
          className="inline-flex items-center min-h-[44px] px-2 hover:text-stone-950 underline underline-offset-2"
        >
          About &amp; Contact
        </Link>
        <span className="text-stone-400" aria-hidden="true">·</span>
        <Link
          href="/privacy"
          className="inline-flex items-center min-h-[44px] px-2 hover:text-stone-950 underline underline-offset-2"
        >
          Privacy Policy
        </Link>
        {CONTACT_EMAIL && (
          <>
            <span className="text-stone-400" aria-hidden="true">·</span>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="inline-flex items-center min-h-[44px] px-2 hover:text-stone-950 underline underline-offset-2"
            >
              {CONTACT_EMAIL}
            </a>
          </>
        )}
      </div>
    </footer>
  );
}
