import Link from "next/link";
import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Privacy Policy | AI Conversations & Human Relationships Survey",
  description:
    "Zero-knowledge privacy principles, anonymous data handling, and anti-duplication safeguards.",
};

const CONTACT_EMAIL = (process.env.NEXT_PUBLIC_CONTACT_EMAIL || "").trim();

export default function PrivacyPage() {
  return (
    <div className="min-h-screen py-6 sm:py-10 px-4 sm:px-6 lg:px-8 max-w-3xl mx-auto w-full flex flex-col justify-between">
      <div>
        <header className="border-b border-stone-300 pb-4 mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-[10px] sm:text-xs uppercase tracking-widest font-semibold text-stone-500">
              Data Protection
            </span>
            <h1 className="serif-title text-xl sm:text-2xl font-bold text-stone-900">
              Privacy Policy
            </h1>
          </div>
          <Link
            href="/"
            className="text-xs font-semibold px-3.5 py-2 rounded-md border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 transition"
          >
            ← Back to Survey
          </Link>
        </header>

        <main className="paper-card rounded-xl p-5 sm:p-8 border border-stone-300/80 space-y-6 text-xs sm:text-sm text-stone-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="serif-title text-base sm:text-lg font-bold text-stone-950">
              Zero-Knowledge Privacy Commitment
            </h2>
            <p>
              This survey is designed around strict zero-knowledge privacy principles so you can
              share honest responses without revealing your identity.
            </p>
          </section>

          <section className="space-y-2 border-t border-stone-200 pt-5">
            <h2 className="serif-title text-base sm:text-lg font-bold text-stone-950">
              1. No Personal Data Collected
            </h2>
            <p>
              We do <strong>not</strong> ask for, collect, or store your name, email address, phone
              number, physical address, or account credentials. Demographic gender is optional and
              may be skipped. Each recorded survey entry is tagged only with a randomly generated
              reference code (e.g., <code>RES-XXXX</code>), an informed-consent confirmation flag,
              completion duration, and a submission timestamp.
            </p>
          </section>

          <section className="space-y-2 border-t border-stone-200 pt-5">
            <h2 className="serif-title text-base sm:text-lg font-bold text-stone-950">
              2. Duplicate &amp; Spam Prevention (One-Way Hashing)
            </h2>
            <p>
              To preserve academic validity and block automated spam or duplicate submissions, our
              server computes an irreversible one-way cryptographic hash (SHA-256 with a server
              salt) from your network address and browser configuration upon submission.
            </p>
            <ul className="list-disc pl-5 space-y-1 text-stone-600">
              <li>Raw IP addresses are <strong>never</strong> written to the database.</li>
              <li>The stored hash cannot be reversed to identify you or your device.</li>
              <li>
                Your browser also stores a local flag (<code>already_submitted</code>) in{" "}
                <code>localStorage</code> solely to prevent accidental repeat submissions.
              </li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-stone-200 pt-5">
            <h2 className="serif-title text-base sm:text-lg font-bold text-stone-950">
              3. Automated Bot Protection
            </h2>
            <p>
              This site uses Google reCAPTCHA v3 to distinguish human participants from automated
              bots. Your use of reCAPTCHA is subject to the{" "}
              <a
                href="https://policies.google.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-stone-900"
              >
                Google Privacy Policy
              </a>{" "}
              and{" "}
              <a
                href="https://policies.google.com/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-stone-900"
              >
                Terms of Service
              </a>
              .
            </p>
          </section>

          <section className="space-y-2 border-t border-stone-200 pt-5">
            <h2 className="serif-title text-base sm:text-lg font-bold text-stone-950">
              4. Research Use &amp; Contact
            </h2>
            <p>
              Anonymized survey responses are used strictly for aggregated academic research and
              statistical publication.{" "}
              {CONTACT_EMAIL ? (
                <>
                  For privacy inquiries, contact{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-mono underline underline-offset-2 text-stone-900"
                  >
                    {CONTACT_EMAIL}
                  </a>
                  .
                </>
              ) : (
                <>
                  For privacy inquiries, please see the{" "}
                  <Link href="/about" className="underline text-stone-900">
                    About &amp; Contact
                  </Link>{" "}
                  page.
                </>
              )}
            </p>
          </section>
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
