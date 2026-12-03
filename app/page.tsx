"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import { Question, SurveySection } from "@/lib/questions";
import type { ScaleScores } from "@/lib/scoring";

declare global {
  interface Window {
    grecaptcha?: {
      ready: (callback: () => void) => void;
      execute: (
        siteKey: string,
        options: { action: string }
      ) => Promise<string>;
    };
  }
}

interface ResultSummary {
  scores: ScaleScores;
  profileLabel: string;
  profileColor: "red" | "yellow" | "green" | "gray";
}

function hashString(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function getCanvasSignature(): string {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 200;
    canvas.height = 40;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "no_canvas";
    ctx.textBaseline = "top";
    ctx.font = "14px Arial";
    ctx.fillStyle = "#1c1917";
    ctx.fillText("survey_integrity_fp_v1", 2, 2);
    ctx.fillStyle = "rgba(16, 185, 129, 0.5)";
    ctx.fillRect(40, 10, 80, 20);
    return hashString(canvas.toDataURL());
  } catch {
    return "canvas_blocked";
  }
}

export default function SurveyPage() {
  const [stage, setStage] = useState<"consent" | "survey" | "success">("consent");
  const [currentSectionIndex, setCurrentSectionIndex] = useState(0);
  const [sections, setSections] = useState<SurveySection[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [unansweredIds, setUnansweredIds] = useState<Set<string>>(new Set());
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [fingerprint, setFingerprint] = useState<string>("");
  const [honeypot, setHoneypot] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completionCode, setCompletionCode] = useState<string>("");
  const [resultSummary, setResultSummary] = useState<ResultSummary | null>(null);
  const [alreadySubmitted, setAlreadySubmitted] = useState<boolean>(false);
  const [alreadySubmittedId, setAlreadySubmittedId] = useState<string | null>(null);
  const autoScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Build deterministic, zero-PII device signature & check localStorage submission flag
  useEffect(() => {
    try {
      const components = [
        navigator.userAgent,
        navigator.language,
        screen.colorDepth,
        `${screen.width}x${screen.height}`,
        new Date().getTimezoneOffset(),
        navigator.hardwareConcurrency || "unknown",
        (navigator as any).deviceMemory || "unknown",
        getCanvasSignature(),
      ];
      setFingerprint(`fp_${hashString(components.join("|||"))}`);
    } catch {
      setFingerprint("fp_fallback_client");
    }

    try {
      const isSubmittedFlag = localStorage.getItem("already_submitted") === "true";
      const prevId = localStorage.getItem("iit_survey_completed_id");
      if (isSubmittedFlag || prevId) {
        setAlreadySubmitted(true);
        if (prevId) {
          setAlreadySubmittedId(prevId);
          setCompletionCode(prevId);
        }
        const savedSummary = localStorage.getItem("iit_survey_completed_summary");
        if (savedSummary) {
          try {
            setResultSummary(JSON.parse(savedSummary));
          } catch {
            // ignore malformed JSON
          }
        }
        setStage("success");
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const fetchQuestions = useCallback(async () => {
    setIsLoadingQuestions(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/questions");
      if (!res.ok) {
        throw new Error(`Server returned status ${res.status}`);
      }
      const data = await res.json();
      if (!data.questions || !Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error("No survey questions were returned.");
      }
      setQuestions(data.questions);
      if (data.sections) setSections(data.sections);
    } catch (err: any) {
      console.error("Failed to load questions:", err);
      setLoadError(
        "Unable to load survey questions right now. Please check your internet connection and click Retry."
      );
    } finally {
      setIsLoadingQuestions(false);
    }
  }, []);

  useEffect(() => {
    fetchQuestions();
  }, [fetchQuestions]);

  // Obtain Google reCAPTCHA v3 token (never sends fake token in production)
  const getRecaptchaToken = async (
    action: string = "submit_survey"
  ): Promise<{ token: string | null; error?: string }> => {
    const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY || "";

    if (!siteKey || siteKey.includes("PLACEHOLDER")) {
      if (process.env.NODE_ENV === "development") {
        return { token: "DEV_BYPASS" };
      }
      return {
        token: null,
        error: "Security configuration is incomplete. Please contact the study administrator.",
      };
    }

    if (typeof window === "undefined" || !window.grecaptcha) {
      if (process.env.NODE_ENV === "development") {
        return { token: "DEV_BYPASS" };
      }
      return {
        token: null,
        error:
          "Security verification (reCAPTCHA) could not load. Please check your internet connection or disable strict ad-blockers for this page, then try again.",
      };
    }

    try {
      const token = await new Promise<string>((resolve, reject) => {
        const timeoutId = setTimeout(() => {
          reject(new Error("reCAPTCHA timed out"));
        }, 7000);

        window.grecaptcha!.ready(() => {
          window
            .grecaptcha!.execute(siteKey, { action })
            .then((tok: string) => {
              clearTimeout(timeoutId);
              if (!tok) reject(new Error("Empty token"));
              else resolve(tok);
            })
            .catch((err) => {
              clearTimeout(timeoutId);
              reject(err);
            });
        });
      });

      return { token };
    } catch (err) {
      console.warn("reCAPTCHA execution error:", err);
      if (process.env.NODE_ENV === "development") {
        return { token: "DEV_BYPASS" };
      }
      return {
        token: null,
        error:
          "Security check failed to complete. Please refresh the page or check your browser settings and try submitting again.",
      };
    }
  };

  const handleAnswerChange = (questionId: string, value: any) => {
    const wasUnanswered = answers[questionId] === undefined;
    const updatedAnswers = {
      ...answers,
      [questionId]: value,
    };

    setAnswers(updatedAnswers);
    setUnansweredIds((prev) => {
      if (!prev.has(questionId)) return prev;
      const next = new Set(prev);
      next.delete(questionId);
      return next;
    });
    setErrorMessage(null);

    if (wasUnanswered && currentSection) {
      const sectionQs = questions.filter((q) => q.sectionId === currentSection.id);
      const currentIdx = sectionQs.findIndex((q) => q.id === questionId);

      // Prefer the next unanswered question after the current one, or any remaining unanswered in section
      const nextQuestion =
        sectionQs.slice(currentIdx + 1).find((q) => updatedAnswers[q.id] === undefined) ||
        sectionQs.find((q) => updatedAnswers[q.id] === undefined);

      if (autoScrollTimerRef.current) {
        clearTimeout(autoScrollTimerRef.current);
      }

      autoScrollTimerRef.current = setTimeout(() => {
        if (nextQuestion) {
          const nextEl = document.getElementById(`q-${nextQuestion.id}`);
          nextEl?.scrollIntoView({ behavior: "smooth", block: "center" });
        } else {
          const navEl = document.getElementById("section-nav-actions");
          navEl?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 180);
    }
  };

  // Focus & scroll cleanly to the first question / section top whenever a new part opens
  useEffect(() => {
    if (stage !== "survey") return;

    if (autoScrollTimerRef.current) {
      clearTimeout(autoScrollTimerRef.current);
      autoScrollTimerRef.current = null;
    }

    // Ensure no premature error/red highlights appear when entering a new section
    setUnansweredIds(new Set());
    setErrorMessage(null);

    const raf = requestAnimationFrame(() => {
      const sectionQs = questions.filter(
        (q) => sections[currentSectionIndex] && q.sectionId === sections[currentSectionIndex].id
      );
      const firstUnanswered = sectionQs.find((q) => answers[q.id] === undefined);

      if (firstUnanswered && sectionQs[0]?.id !== firstUnanswered.id) {
        const targetEl = document.getElementById(`q-${firstUnanswered.id}`);
        targetEl?.scrollIntoView({ behavior: "smooth", block: "center" });
      } else {
        window.scrollTo({ top: 0, behavior: "auto" });
      }
    });

    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, currentSectionIndex]);

  const handleStartSurvey = () => {
    let storedFlag = false;
    try {
      storedFlag = localStorage.getItem("already_submitted") === "true";
    } catch {
      // ignore storage errors
    }
    if (alreadySubmitted || storedFlag) {
      setAlreadySubmitted(true);
      setErrorMessage(
        `A survey response${alreadySubmittedId ? ` (${alreadySubmittedId})` : ""} has already been submitted from this device. Each participant may submit only once.`
      );
      return;
    }
    if (!ageConfirmed) {
      setErrorMessage("Please check the box confirming you are between 18 and 25 years old to proceed.");
      return;
    }
    if (loadError) {
      setErrorMessage("Please retry loading the survey questions before continuing.");
      return;
    }
    if (questions.length === 0) {
      setErrorMessage("Survey questions are still loading. Please wait a moment and try again.");
      return;
    }
    setErrorMessage(null);
    setStage("survey");
    setCurrentSectionIndex(0);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const currentSection = sections[currentSectionIndex];
  const currentSectionQuestions = questions.filter(
    (q) => currentSection && q.sectionId === currentSection.id
  );

  const validateCurrentSection = (): boolean => {
    const unanswered = currentSectionQuestions.filter(
      (q) => q.required && answers[q.id] === undefined
    );
    if (unanswered.length > 0) {
      setUnansweredIds(new Set(unanswered.map((q) => q.id)));
      setErrorMessage(
        `Please answer all highlighted questions in this section before continuing (${unanswered.length} remaining).`
      );
      const el = document.getElementById(`q-${unanswered[0].id}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return false;
    }

    // Early eligibility screening on Part 1
    if (
      currentSection?.id === "demo" &&
      (answers["demo_age"] === "Under 18" || answers["demo_age"] === "Over 25")
    ) {
      setErrorMessage(
        "Eligibility Notice: Thank you for your interest, but this study is restricted to participants aged 18 to 25."
      );
      return false;
    }

    setUnansweredIds(new Set());
    setErrorMessage(null);
    return true;
  };

  const handleNextSection = () => {
    if (autoScrollTimerRef.current) {
      clearTimeout(autoScrollTimerRef.current);
      autoScrollTimerRef.current = null;
    }
    if (!validateCurrentSection()) return;
    if (currentSectionIndex < sections.length - 1) {
      setUnansweredIds(new Set());
      setErrorMessage(null);
      setCurrentSectionIndex((prev) => prev + 1);
    }
  };

  const handlePrevSection = () => {
    if (autoScrollTimerRef.current) {
      clearTimeout(autoScrollTimerRef.current);
      autoScrollTimerRef.current = null;
    }
    setErrorMessage(null);
    setUnansweredIds(new Set());
    if (currentSectionIndex > 0) {
      setCurrentSectionIndex((prev) => prev - 1);
    }
  };

  const handleSubmit = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;

    // Extra FE guard: block submission if localStorage flag is already set
    try {
      if (alreadySubmitted || localStorage.getItem("already_submitted") === "true") {
        setAlreadySubmitted(true);
        setErrorMessage(
          "A response has already been submitted from this device. Only one submission per participant is allowed."
        );
        return;
      }
    } catch {
      // ignore storage errors
    }

    if (!validateCurrentSection()) return;

    // Final verification across all sections
    const allUnanswered = questions.filter(
      (q) => q.required && answers[q.id] === undefined
    );
    if (allUnanswered.length > 0) {
      setUnansweredIds(new Set(allUnanswered.map((q) => q.id)));
      setErrorMessage(
        `Please complete all survey questions before submitting (${allUnanswered.length} item(s) missing).`
      );
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const recaptcha = await getRecaptchaToken("submit_survey");
      if (!recaptcha.token) {
        setErrorMessage(
          recaptcha.error ||
            "Security verification failed. Please refresh the page and try again."
        );
        setIsSubmitting(false);
        return;
      }

      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answers,
          fingerprint,
          recaptchaToken: recaptcha.token,
          _hp: honeypot,
        }),
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok || !data?.success) {
        const fallbackByStatus =
          res.status === 429
            ? "Submission limit reached or duplicate entry detected. Please only submit once."
            : res.status === 403
            ? "Security check failed. Please refresh and try again."
            : res.status === 422
            ? "You do not meet the 18–25 age requirement for this study."
            : res.status >= 500
            ? "A temporary server error occurred. Your answers are preserved—please click Submit again in a few seconds."
            : "Could not submit your response. Please check your answers and try again.";

        if (res.status === 429 && data?.error?.includes("Duplicate")) {
          try {
            localStorage.setItem("already_submitted", "true");
            setAlreadySubmitted(true);
          } catch {
            // ignore storage errors
          }
        }

        setErrorMessage(data?.error || fallbackByStatus);
        setIsSubmitting(false);
        return;
      }

      const savedId = data.responseId || "RES-CONFIRMED";
      setCompletionCode(savedId);
      setAlreadySubmitted(true);
      setAlreadySubmittedId(savedId);
      if (data.resultSummary) {
        setResultSummary(data.resultSummary);
      }
      try {
        localStorage.setItem("already_submitted", "true");
        localStorage.setItem("iit_survey_completed_id", savedId);
        if (data.resultSummary) {
          localStorage.setItem(
            "iit_survey_completed_summary",
            JSON.stringify(data.resultSummary)
          );
        }
      } catch {
        // ignore storage errors
      }
      setStage("success");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setErrorMessage(
        "Network connection lost while submitting. Your answers are still on this page—please check your connection and click Submit again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const answeredCount = Object.keys(answers).length;
  const progressPercent =
    questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  return (
    <div className="min-h-screen py-4 sm:py-8 px-3 sm:px-6 lg:px-8 max-w-3xl mx-auto w-full flex flex-col justify-between">
      <div>
        {/* Academic Header */}
        <header className="border-b border-stone-300 pb-3 sm:pb-5 mb-4 sm:mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-4">
          <div>
            <span className="text-[10px] sm:text-xs uppercase tracking-widest font-semibold text-stone-500">
              Research Survey
            </span>
            <h1 className="serif-title text-xl sm:text-2xl font-bold text-stone-900 leading-tight">
              AI Conversations & Human Relationships
            </h1>
            <h3 className="serif-title font-bold text-stone-900 leading-tight text-xs sm:text-sm mt-0.5">
              Understanding how young adults interact with AI companions and handle relationships
            </h3>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-mono bg-stone-100 text-stone-700 py-0.5 px-2.5 rounded border border-stone-200 self-start sm:self-auto">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            100% Anonymous · Confidential
          </div>
        </header>

        {/* STAGE 1: Informed Consent & Inclusion */}
        {stage === "consent" && (
          <section className="paper-card rounded-lg p-5 sm:p-8 mb-6 border border-stone-300">
            <div className="border-b border-stone-200 pb-3 mb-4">
              <h2 className="serif-title text-lg sm:text-xl font-bold text-stone-900">
                About This Survey & Consent
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Age: 18–25 years · ~4 minutes to complete · 24 multiple-choice questions
              </p>
            </div>

            {alreadySubmitted && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs rounded p-3.5 mb-4">
                <strong>Thank you!</strong> You have already completed this survey from this device
                {alreadySubmittedId ? (
                  <>
                    {" "}
                    (Reference ID: <span className="font-mono font-bold">{alreadySubmittedId}</span>)
                  </>
                ) : null}
                . Only one response per participant is permitted.
              </div>
            )}

            {loadError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded p-3 mb-4 flex items-center justify-between gap-2">
                <span>{loadError}</span>
                <button
                  type="button"
                  onClick={fetchQuestions}
                  className="px-3 py-1 bg-rose-800 text-white rounded font-semibold hover:bg-rose-700 cursor-pointer flex-shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            <div className="space-y-3.5 text-xs sm:text-sm text-stone-700 leading-relaxed">
              <p>
                <strong>Study Overview:</strong> This anonymous survey explores how young adults use
                conversational AI chatbots (such as ChatGPT, Character.AI, or Replika) and how they
                communicate and resolve differences in everyday relationships.
              </p>

              <div className="bg-stone-50 rounded p-3.5 border border-stone-200 text-xs space-y-1.5 text-stone-600">
                <div className="font-semibold text-stone-900 text-xs">
                  Your Privacy & Data Protection:
                </div>
                <p>
                  • <strong>No Personal Details:</strong> We do not ask for or store your name,
                  email, phone number, or address.
                </p>
                <p>
                  • <strong>Anonymity:</strong> Your answers are private and mathematically scrambled
                  to ensure honest, anonymous research data.
                </p>
              </div>

              <div className="pt-1">
                <label className="flex items-start gap-2.5 cursor-pointer select-none bg-stone-50 p-3 rounded border border-stone-200 hover:border-stone-400 transition">
                  <input
                    type="checkbox"
                    checked={ageConfirmed}
                    onChange={(e) => {
                      setAgeConfirmed(e.target.checked);
                      setErrorMessage(null);
                    }}
                    className="mt-0.5 h-4 w-4 rounded border-stone-300 text-stone-900 focus:ring-stone-500 cursor-pointer flex-shrink-0"
                  />
                  <span className="text-xs text-stone-800 font-medium leading-normal">
                    I confirm that I am between <strong>18 and 25 years old</strong>, and I consent
                    to the anonymous use of my responses for academic research and publication.
                  </span>
                </label>
              </div>

              {/* Google reCAPTCHA v3 Security Badge & Terms */}
              <div className="pt-2">
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-stone-500">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>Protected by Google reCAPTCHA v3</span>
                </div>
                <p className="text-[10px] text-stone-400 mt-0.5 leading-tight">
                  This site is protected by reCAPTCHA and the Google{" "}
                  <a
                    href="https://policies.google.com/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-stone-600"
                  >
                    Privacy Policy
                  </a>{" "}
                  and{" "}
                  <a
                    href="https://policies.google.com/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-stone-600"
                  >
                    Terms of Service
                  </a>{" "}
                  apply.
                </p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded p-2.5 mt-2"
                >
                  {errorMessage}
                </div>
              )}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleStartSurvey}
                  disabled={!ageConfirmed || isLoadingQuestions || alreadySubmitted}
                  className={`w-full py-3 text-sm font-semibold rounded-md shadow-sm transition-all ${
                    ageConfirmed && !isLoadingQuestions && !alreadySubmitted
                      ? "bg-stone-900 text-white hover:bg-stone-800 cursor-pointer active:scale-[0.99]"
                      : "bg-stone-200 text-stone-400 cursor-not-allowed"
                  }`}
                >
                  {isLoadingQuestions ? "Loading Survey Questions..." : "Begin Survey →"}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* STAGE 2: Section-by-Section Questionnaire */}
        {stage === "survey" && currentSection && (
          <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
            {/* Invisible Honeypot Field (anti-bot trap) */}
            <input
              type="text"
              name="website_url_trap"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              style={{
                position: "absolute",
                left: "-9999px",
                width: "1px",
                height: "1px",
                opacity: 0,
              }}
            />

            {/* Sticky Compact Header for Mobile */}
            <div className="sticky top-0 z-30 bg-[#f4f2ee]/95 backdrop-blur-md py-2.5 border-b border-stone-300/80">
              <div className="flex justify-between items-center text-xs font-mono text-stone-700 mb-1.5">
                <span className="font-semibold text-stone-900">
                  Part {currentSectionIndex + 1} of {sections.length}:{" "}
                  {currentSection.title.replace(/^\d+\.\s*/, "").split("(")[0]}
                </span>
                <span className="font-semibold">
                  {answeredCount}/{questions.length} ({progressPercent}%)
                </span>
              </div>
              <div className="w-full bg-stone-200 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-stone-900 h-2 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                ></div>
              </div>
            </div>

            {/* Current Section Header + Questions */}
            <div key={currentSection.id} className="animate-section-in space-y-4">
              <div
                id="survey-section-top"
                className="scroll-mt-20 paper-card rounded-xl p-4 sm:p-6 border border-stone-300/80"
              >
                <h2 className="serif-title text-lg sm:text-xl font-bold text-stone-950">
                  {currentSection.title}
                </h2>
                {currentSection.description && (
                  <p className="text-xs sm:text-sm text-stone-600 mt-1">{currentSection.description}</p>
                )}
                {currentSection.prompt && (
                  <div className="mt-3 bg-amber-50/70 p-3 rounded-lg text-xs sm:text-sm font-medium text-stone-900 border-l-4 border-stone-800 leading-relaxed">
                    {currentSection.prompt}
                  </div>
                )}
              </div>

              {/* Questions List for Current Section */}
              <div className="space-y-4">
                {(() => {
                  const firstUnanswered = currentSectionQuestions.find(
                    (item) => answers[item.id] === undefined
                  );
                  return currentSectionQuestions.map((q, qIdx) => {
                    const isAnswered = answers[q.id] !== undefined;
                    const isMissing = unansweredIds.has(q.id);
                    const isActiveFocus = firstUnanswered?.id === q.id && !isMissing;
                    const selectedVal = answers[q.id];
                    const selectedOption = q.options.find((o) => o.value === selectedVal);

                    return (
                      <div
                        key={q.id}
                        id={`q-${q.id}`}
                        role="group"
                        aria-labelledby={`q-label-${q.id}`}
                        className={`scroll-mt-20 p-4 sm:p-6 rounded-xl transition-all duration-200 bg-white min-w-0 overflow-hidden ${
                          isMissing
                            ? "border-2 border-rose-500 ring-2 ring-rose-200 shadow-md"
                            : isActiveFocus
                            ? "border-2 border-stone-900 ring-4 ring-stone-900/5 shadow-md"
                            : isAnswered
                            ? "border border-emerald-200/90 shadow-sm"
                            : "border border-stone-200 shadow-sm hover:border-stone-300"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold tracking-wide ${
                              isMissing
                                ? "bg-rose-600 text-white"
                                : isActiveFocus
                                ? "bg-stone-900 text-white"
                                : isAnswered
                                ? "bg-emerald-100 text-emerald-900"
                                : "bg-stone-100 text-stone-600"
                            }`}
                          >
                            {isAnswered ? "✓ " : ""}Q{qIdx + 1} of {currentSectionQuestions.length}
                          </span>
                          {isActiveFocus && (
                            <span className="text-[11px] font-medium text-stone-600">
                              Current Question
                            </span>
                          )}
                          {isMissing && (
                            <span className="text-[11px] font-semibold text-rose-700">
                              Required
                            </span>
                          )}
                        </div>

                        <h3
                          id={`q-label-${q.id}`}
                          className="text-[15px] sm:text-[17px] font-semibold text-stone-950 mb-4 leading-relaxed break-words"
                        >
                          {q.text}
                          {q.required && (
                            <span className="text-rose-500 ml-1" title="Required">
                              *
                            </span>
                          )}
                        </h3>

                        {/* Compact Likert Number Track for 1-7 or 1-5 scales */}
                        {q.scaleMin && q.scaleMax ? (
                          <div className="space-y-2">
                            <div
                              className={`grid ${
                                q.scaleMax === 7
                                  ? "grid-cols-7 gap-1 sm:gap-2"
                                  : "grid-cols-5 gap-1.5 sm:gap-2.5"
                              }`}
                            >
                              {q.options.map((opt) => {
                                const selected = selectedVal === opt.value;
                                return (
                                  <button
                                    type="button"
                                    key={opt.value}
                                    onClick={() => handleAnswerChange(q.id, opt.value)}
                                    className={`min-w-0 h-11 sm:h-12 rounded-lg flex items-center justify-center font-mono text-sm sm:text-base font-bold transition-all cursor-pointer select-none active:scale-95 ${
                                      selected
                                        ? "bg-stone-900 text-white shadow-md ring-2 ring-stone-900 ring-offset-1"
                                        : "bg-stone-50 text-stone-800 border border-stone-300 hover:border-stone-600 hover:bg-stone-100"
                                    }`}
                                  >
                                    {opt.value}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Endpoint Labels */}
                            <div className="flex justify-between items-start gap-2 text-[11px] text-stone-600 pt-0.5">
                              <span className="font-medium leading-tight">
                                1 = {q.options[0]?.label.replace(/^\d+\s*-\s*/, "")}
                              </span>
                              <span className="font-medium text-right leading-tight">
                                {q.scaleMax} ={" "}
                                {q.options[q.options.length - 1]?.label.replace(
                                  /^\d+\s*-\s*/,
                                  ""
                                )}
                              </span>
                            </div>

                            {/* Clear Selected Choice Pill */}
                            <div className="flex justify-center pt-0.5 min-h-[24px]">
                              {selectedOption ? (
                                <span className="bg-stone-900 text-white font-semibold text-[11px] px-3 py-0.5 rounded-full">
                                  Selected: {selectedOption.label}
                                </span>
                              ) : (
                                <span className="text-stone-400 text-[11px] font-mono">
                                  Tap a number (1–{q.scaleMax})
                                </span>
                              )}
                            </div>
                          </div>
                        ) : q.id === "demo_age" ? (
                          <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 sm:gap-2">
                            {q.options.map((opt) => {
                              const selected = selectedVal === opt.value;
                              const isBoundary =
                                opt.value === "Under 18" || opt.value === "Over 25";
                              return (
                                <button
                                  type="button"
                                  key={opt.value}
                                  onClick={() => handleAnswerChange(q.id, opt.value)}
                                  className={`min-w-0 h-10 sm:h-11 rounded-lg text-xs sm:text-sm transition-all font-semibold select-none cursor-pointer active:scale-95 ${
                                    isBoundary ? "col-span-4 sm:col-span-1" : ""
                                  } ${
                                    selected
                                      ? "bg-stone-900 text-white shadow-md ring-2 ring-stone-900 ring-offset-1"
                                      : "bg-stone-50 text-stone-800 border border-stone-300 hover:border-stone-600 hover:bg-stone-100"
                                  }`}
                                >
                                  {opt.value}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {q.options.map((opt) => {
                              const selected = selectedVal === opt.value;
                              return (
                                <button
                                  type="button"
                                  key={opt.value}
                                  onClick={() => handleAnswerChange(q.id, opt.value)}
                                  className={`w-full text-left p-3 rounded-lg text-xs sm:text-sm transition-all font-medium flex items-center justify-between gap-2 border cursor-pointer select-none active:scale-[0.99] ${
                                    selected
                                      ? "bg-stone-900 text-white border-stone-900 shadow-md"
                                      : "bg-stone-50 text-stone-900 border-stone-300 hover:border-stone-600 hover:bg-stone-100"
                                  }`}
                                >
                                  <span className="break-words">{opt.label}</span>
                                  {selected && (
                                    <span className="font-mono text-xs font-bold flex-shrink-0">
                                      ✓
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="bg-rose-50 border border-rose-300 text-rose-800 text-xs rounded p-3 leading-relaxed"
              >
                <strong>Error:</strong> {errorMessage}
              </div>
            )}

            {/* Bottom Navigation Buttons */}
            <div id="section-nav-actions" className="scroll-mt-20 flex items-center justify-between gap-3 pt-2 pb-6">
              {currentSectionIndex > 0 ? (
                <button
                  type="button"
                  onClick={handlePrevSection}
                  className="px-4 py-2.5 border border-stone-300 rounded text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 active:scale-95 transition cursor-pointer"
                >
                  ← Back
                </button>
              ) : (
                <div></div>
              )}

              {currentSectionIndex < sections.length - 1 ? (
                <button
                  key="btn-next-section"
                  type="button"
                  onClick={handleNextSection}
                  className="px-6 py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded text-xs font-semibold shadow transition active:scale-95 cursor-pointer ml-auto"
                >
                  Continue to Part {currentSectionIndex + 2} →
                </button>
              ) : (
                <button
                  key="btn-submit-survey"
                  type="button"
                  onClick={handleSubmit}
                  disabled={isSubmitting}
                  className={`px-6 py-2.5 rounded text-xs font-semibold shadow transition active:scale-95 cursor-pointer ml-auto ${
                    isSubmitting
                      ? "bg-stone-400 text-white cursor-wait"
                      : "bg-emerald-800 hover:bg-emerald-700 text-white"
                  }`}
                >
                  {isSubmitting ? "Verifying & Submitting..." : "Submit Survey ✓"}
                </button>
              )}
            </div>
          </form>
        )}

        {/* STAGE 3: Completion Modal with Participant Score Summary */}
        {stage === "success" && (
          <section className="paper-card rounded-lg p-5 sm:p-8 border border-stone-300 space-y-5 my-4 sm:my-6">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 bg-emerald-100 text-emerald-800 rounded-full flex items-center justify-center mx-auto text-xl font-bold">
                ✓
              </div>

              <h2 className="serif-title text-xl sm:text-2xl font-bold text-stone-900">
                Response Recorded Successfully
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                Thank you for participating in this study. Your responses have been saved anonymously, and only one submission per device is allowed.
              </p>

              {completionCode && (
                <div className="bg-stone-50 border border-stone-200 rounded p-2.5 max-w-xs mx-auto text-xs font-mono text-stone-700">
                  <span className="text-stone-400 block text-[9px] uppercase tracking-wider">
                    Confirmation ID
                  </span>
                  <span className="text-sm font-bold text-stone-900 mt-0.5 block tracking-wider">
                    {completionCode}
                  </span>
                </div>
              )}
            </div>

            {/* Participant Personal Score Breakdown */}
            {resultSummary && (
              <div className="border-t border-stone-200 pt-5 space-y-4">
                <div className="text-center">
                  <h3 className="serif-title text-base sm:text-lg font-bold text-stone-900">
                    Your Personal Score Summary
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Here is a breakdown of your self-reported patterns across the four areas of the survey:
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* 1. AI Companion Habits */}
                  <div className="bg-stone-50 rounded-md p-3.5 border border-stone-200 space-y-1.5">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-stone-800">AI Companion Reliance</span>
                      <span className="font-mono font-bold text-stone-900">
                        {resultSummary.scores.aicds} / {resultSummary.scores.maxAicds}
                      </span>
                    </div>
                    <div className="w-full bg-stone-200 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-stone-900 h-2 rounded-full"
                        style={{
                          width: `${Math.round(
                            (resultSummary.scores.aicds / resultSummary.scores.maxAicds) * 100
                          )}%`,
                        }}
                      ></div>
                    </div>
                    <p className="text-[11px] text-stone-500">
                      {resultSummary.scores.isHighDependence
                        ? "High reliance — you frequently turn to AI companions for comfort or routine."
                        : "Balanced — your AI usage stays within moderate or low reliance."}
                    </p>
                  </div>

                  {/* 2. Emotional Support from AI */}
                  <div className="bg-stone-50 rounded-md p-3.5 border border-stone-200 space-y-1.5">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-stone-800">AI Emotional Support</span>
                      <span className="font-mono font-bold text-stone-900">
                        {resultSummary.scores.validation} / {resultSummary.scores.maxValidation}
                      </span>
                    </div>
                    <div className="w-full bg-stone-200 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-stone-700 h-2 rounded-full"
                        style={{
                          width: `${Math.round(
                            (resultSummary.scores.validation / resultSummary.scores.maxValidation) *
                              100
                          )}%`,
                        }}
                      ></div>
                    </div>
                    <p className="text-[11px] text-stone-500">
                      {resultSummary.scores.isHighValidation
                        ? "High perceived support — you feel strongly heard and comforted by AI."
                        : "Moderate/low — you rely less on AI for emotional validation."}
                    </p>
                  </div>

                  {/* 3. Conflict Avoidance */}
                  <div className="bg-stone-50 rounded-md p-3.5 border border-stone-200 space-y-1.5">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-stone-800">Conflict Avoidance</span>
                      <span className="font-mono font-bold text-stone-900">
                        {resultSummary.scores.avoidance} / {resultSummary.scores.maxAvoidance}
                      </span>
                    </div>
                    <div className="w-full bg-stone-200 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-amber-600 h-2 rounded-full"
                        style={{
                          width: `${Math.round(
                            (resultSummary.scores.avoidance / resultSummary.scores.maxAvoidance) * 100
                          )}%`,
                        }}
                      ></div>
                    </div>
                    <p className="text-[11px] text-stone-500">
                      {resultSummary.scores.isHighAvoidance
                        ? "High avoidance — you tend to step back from direct interpersonal friction."
                        : "Low/moderate avoidance — you do not strongly avoid tough conversations."}
                    </p>
                  </div>

                  {/* 4. Collaborative Problem Solving */}
                  <div className="bg-stone-50 rounded-md p-3.5 border border-stone-200 space-y-1.5">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-stone-800">Collaborative Resolution</span>
                      <span className="font-mono font-bold text-stone-900">
                        {resultSummary.scores.collab} / {resultSummary.scores.maxCollab}
                      </span>
                    </div>
                    <div className="w-full bg-stone-200 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-emerald-700 h-2 rounded-full"
                        style={{
                          width: `${Math.round(
                            (resultSummary.scores.collab / resultSummary.scores.maxCollab) * 100
                          )}%`,
                        }}
                      ></div>
                    </div>
                    <p className="text-[11px] text-stone-500">
                      {resultSummary.scores.isLowCollab
                        ? "Lower collaboration — mutually working through disagreements feels harder right now."
                        : "Active collaboration — you work with others to find balanced solutions."}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <p className="text-center text-[11px] text-stone-400 pt-2">
              You may now safely close this browser window or tab.
            </p>
          </section>
        )}
      </div>

      {/* Academic Footer */}
      <footer className="pt-4 border-t border-stone-200 text-center text-[10px] text-stone-400">
        Academic Research Study · Anonymous & Confidential
      </footer>
    </div>
  );
}
