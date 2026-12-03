import Link from "next/link";

const CONTACT_EMAIL = (process.env.NEXT_PUBLIC_CONTACT_EMAIL || "").trim();

export function SiteFooter() {
  return (
    <footer className="mt-6 pt-4 border-t border-stone-200 text-center text-[11px] text-stone-500 space-y-1.5">
      <div className="text-[10px] text-stone-400">
        Academic Research Study · Anonymous &amp; Confidential
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <Link href="/about" className="hover:text-stone-900 underline underline-offset-2">
          About &amp; Contact
        </Link>
        <span className="text-stone-300" aria-hidden="true">·</span>
        <Link href="/privacy" className="hover:text-stone-900 underline underline-offset-2">
          Privacy Policy
        </Link>
        {CONTACT_EMAIL && (
          <>
            <span className="text-stone-300" aria-hidden="true">·</span>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="hover:text-stone-900 underline underline-offset-2"
            >
              {CONTACT_EMAIL}
            </a>
          </>
        )}
      </div>
    </footer>
  );
}
