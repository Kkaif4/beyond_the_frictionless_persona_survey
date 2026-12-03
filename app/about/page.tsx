import Link from "next/link";
import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "About & Contact | AI Conversations & Human Relationships Survey",
  description:
    "Overview, eligibility details, and researcher contact information for the academic survey study.",
};

const CONTACT_EMAIL =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL || "kkaifshaikh.27@gmail.com";
const RESEARCHER_NAME =
  process.env.NEXT_PUBLIC_RESEARCHER_NAME || "Research Study Coordinator (IIT Research Project)";

export default function AboutPage() {
  return (
    <div className="min-h-screen py-6 sm:py-10 px-4 sm:px-6 lg:px-8 max-w-3xl mx-auto w-full flex flex-col justify-between">
      <div>
        <header className="border-b border-stone-300 pb-4 mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-[10px] sm:text-xs uppercase tracking-widest font-semibold text-stone-500">
              Research Survey
            </span>
            <h1 className="serif-title text-xl sm:text-2xl font-bold text-stone-900">
              About This Study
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
              Study Overview
            </h2>
            <p>
              <strong>AI Conversations &amp; Human Relationships</strong> is an independent,
              anonymous academic research study exploring how young adults interact with
              conversational AI chatbots and how those experiences relate to everyday interpersonal
              communication.
            </p>
          </section>

          <section className="space-y-2 border-t border-stone-200 pt-5">
            <h2 className="serif-title text-base sm:text-lg font-bold text-stone-950">
              Participation &amp; Eligibility
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-stone-700">
              <li>
                <strong>Age Requirement:</strong> Participants must be between <strong>18 and 25 years old</strong>.
              </li>
              <li>
                <strong>Duration:</strong> 24 multiple-choice questions taking approximately <strong>4 minutes</strong>.
              </li>
              <li>
                <strong>Voluntary Participation:</strong> Participation is completely voluntary; you
                may exit at any time before submitting without penalty.
              </li>
              <li>
                <strong>One Response Per Participant:</strong> To maintain statistical integrity,
                each participant may submit only one completed survey.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5 border-t border-stone-200 pt-5">
            <h2 className="serif-title text-base sm:text-lg font-bold text-stone-950">
              Contact Information
            </h2>
            <p>
              If you have questions about this study, encounter a technical issue, or wish to learn
              more about how anonymized findings are used, please reach out:
            </p>
            <div className="bg-stone-50 rounded-lg p-4 border border-stone-200 space-y-1.5 text-xs">
              <div>
                <span className="text-stone-500 font-medium">Coordinator:</span>{" "}
                <span className="text-stone-900 font-semibold">{RESEARCHER_NAME}</span>
              </div>
              <div>
                <span className="text-stone-500 font-medium">Email:</span>{" "}
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="text-stone-900 font-mono underline underline-offset-2 hover:text-stone-600"
                >
                  {CONTACT_EMAIL}
                </a>
              </div>
            </div>
          </section>
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
