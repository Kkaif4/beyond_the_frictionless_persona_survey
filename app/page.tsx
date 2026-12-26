"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { Question, SurveySection } from "@/lib/questions";
import { SiteFooter } from "@/components/SiteFooter";
import { buildParticipantReflection, ParticipantReflection } from "@/lib/reflection";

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

const STORAGE_KEYS = {
  ALREADY_SUBMITTED: "already_submitted",
  COMPLETED_ID: "iit_survey_completed_id",
  COMPLETED_REFLECTION: "iit_survey_completed_reflection",
  STARTED_AT: "iit_survey_started_at",
  DRAFT: "iit_survey_draft_v1",
} as const;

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
  const [surveyStartedAt, setSurveyStartedAt] = useState<number | null>(null);
  const [fingerprint, setFingerprint] = useState<string>("");
  const [honeypot, setHoneypot] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completionCode, setCompletionCode] = useState<string>("");
  const [alreadySubmitted, setAlreadySubmitted] = useState<boolean>(false);
  const [alreadySubmittedId, setAlreadySubmittedId] = useState<string | null>(null);
  const [reflection, setReflection] = useState<ParticipantReflection | null>(null);
  const [consentHighlight, setConsentHighlight] = useState(false);
  const autoScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasRestoredDraftRef = useRef(false);
  const consentBoxRef = useRef<HTMLDivElement | null>(null);

  // Build deterministic, zero-PII device signature & restore local submission / timer state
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
      const isSubmittedFlag = localStorage.getItem(STORAGE_KEYS.ALREADY_SUBMITTED) === "true";
      const prevId = localStorage.getItem(STORAGE_KEYS.COMPLETED_ID);
      if (isSubmittedFlag || prevId) {
        setAlreadySubmitted(true);
        if (prevId) {
          setAlreadySubmittedId(prevId);
          setCompletionCode(prevId);
        }
        try {
          const rawRef = localStorage.getItem(STORAGE_KEYS.COMPLETED_REFLECTION);
          if (rawRef) setReflection(JSON.parse(rawRef));
        } catch {
          // ignore invalid reflection cache
        }
        setStage("success");
        localStorage.removeItem(STORAGE_KEYS.DRAFT);
      } else {
        const rawDraft =
          localStorage.getItem(STORAGE_KEYS.DRAFT) || sessionStorage.getItem(STORAGE_KEYS.DRAFT);
        if (rawDraft) {
          const parsedDraft = JSON.parse(rawDraft);
          if (parsedDraft && typeof parsedDraft === "object") {
            if (parsedDraft.answers && typeof parsedDraft.answers === "object") {
              setAnswers(parsedDraft.answers);
            }
            if (typeof parsedDraft.ageConfirmed === "boolean") {
              setAgeConfirmed(parsedDraft.ageConfirmed);
            }
            if (typeof parsedDraft.currentSectionIndex === "number" && parsedDraft.currentSectionIndex >= 0) {
              setCurrentSectionIndex(parsedDraft.currentSectionIndex);
            }
            if (parsedDraft.stage === "survey" && parsedDraft.ageConfirmed) {
              setStage("survey");
            }
          }
        }
      }
      // Clean up legacy summary cache if present
      localStorage.removeItem("iit_survey_completed_summary");
    } catch {
      // ignore storage errors
    }

    try {
      const savedStart =
        sessionStorage.getItem(STORAGE_KEYS.STARTED_AT) || localStorage.getItem(STORAGE_KEYS.STARTED_AT);
      if (savedStart) {
        const parsed = Number(savedStart);
        if (Number.isFinite(parsed) && parsed > 0) {
          setSurveyStartedAt(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
    hasRestoredDraftRef.current = true;
  }, []);

  // Persist in-progress answers and active section across reloads / interrupted tabs
  useEffect(() => {
    if (!hasRestoredDraftRef.current || alreadySubmitted || stage === "success") return;
    try {
      const payload = JSON.stringify({
        stage,
        currentSectionIndex,
        ageConfirmed,
        answers,
      });
      localStorage.setItem(STORAGE_KEYS.DRAFT, payload);
      sessionStorage.setItem(STORAGE_KEYS.DRAFT, payload);
    } catch {
      // ignore storage errors
    }
  }, [stage, currentSectionIndex, ageConfirmed, answers, alreadySubmitted]);

  // Clamp restored section index safely once sections load from API
  useEffect(() => {
    if (sections.length > 0 && currentSectionIndex >= sections.length) {
      setCurrentSectionIndex(sections.length - 1);
    }
  }, [sections.length, currentSectionIndex]);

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

    if (typeof window === "undefined") {
      return { token: null, error: "Browser environment unavailable." };
    }

    if (!window.grecaptcha) {
      // Attempt in-place script load once in case user paused an ad-blocker before clicking Retry
      await new Promise<void>((resolve) => {
        const existing = document.querySelector<HTMLScriptElement>(
          'script[src*="google.com/recaptcha/api.js"]'
        );
        if (!existing) {
          const s = document.createElement("script");
          s.src = `https://www.google.com/recaptcha/api.js?render=${siteKey}`;
          s.async = true;
          document.head.appendChild(s);
        }
        const t0 = Date.now();
        const iv = setInterval(() => {
          if (window.grecaptcha || Date.now() - t0 > 3000) {
            clearInterval(iv);
            resolve();
          }
        }, 120);
      });
    }

    if (!window.grecaptcha) {
      if (process.env.NODE_ENV === "development") {
        return { token: "DEV_BYPASS" };
      }
      return {
        token: null,
        error:
          "Security verification (reCAPTCHA) could not load, often due to an ad blocker or strict script protection. Your answers remain saved—please pause blockers for this page and click Retry Submission.",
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
          "Security check failed to complete. Your answers remain safely saved—please check your connection or blocker settings and click Retry Submission.",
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

      // Prefer the next unanswered required question (or next unanswered overall) after the current item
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
      storedFlag = localStorage.getItem(STORAGE_KEYS.ALREADY_SUBMITTED) === "true";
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
      setConsentHighlight(true);
      setErrorMessage(
        "Please tick the consent confirmation box above before beginning the survey."
      );
      consentBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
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

    // Persist survey start timestamp so refreshes preserve elapsed duration
    const nowMs = Date.now();
    try {
      const existing =
        sessionStorage.getItem(STORAGE_KEYS.STARTED_AT) || localStorage.getItem(STORAGE_KEYS.STARTED_AT);
      if (!existing) {
        sessionStorage.setItem(STORAGE_KEYS.STARTED_AT, String(nowMs));
        localStorage.setItem(STORAGE_KEYS.STARTED_AT, String(nowMs));
        setSurveyStartedAt(nowMs);
      } else {
        const parsed = Number(existing);
        setSurveyStartedAt(Number.isFinite(parsed) && parsed > 0 ? parsed : nowMs);
      }
    } catch {
      setSurveyStartedAt((prev) => prev || nowMs);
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
        `Please answer all required highlighted questions in this section before continuing (${unanswered.length} remaining).`
      );
      const el = document.getElementById(`q-${unanswered[0].id}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return false;
    }

    // Early eligibility screening on Part 1 (Age 18–25 & Prior AI chatbot experience)
    if (currentSection?.id === "demo") {
      if (answers["demo_age"] === "Under 18" || answers["demo_age"] === "Over 25") {
        setErrorMessage(
          "Eligibility Notice: Thank you for your interest, but this study is restricted to participants aged 18 to 25."
        );
        return false;
      }
      if (
        answers["demo_freq"] === "Never" ||
        answers["demo_hours"] === "0 hours (Never)"
      ) {
        setErrorMessage(
          "Eligibility Notice: Thank you for your interest, but this study is restricted to participants with prior experience using conversational AI chatbots."
        );
        return false;
      }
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

  const getElapsedDurationSeconds = (): number | null => {
    let startTime = surveyStartedAt;
    try {
      const stored = sessionStorage.getItem(STORAGE_KEYS.STARTED_AT);
      if (stored) {
        const parsed = Number(stored);
        if (Number.isFinite(parsed) && parsed > 0) {
          startTime = parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    if (!startTime) return null;
    return Math.max(0, Math.round((Date.now() - startTime) / 1000));
  };

  const handleSubmit = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;

    // Extra FE guard: block submission if localStorage flag is already set
    try {
      if (alreadySubmitted || localStorage.getItem(STORAGE_KEYS.ALREADY_SUBMITTED) === "true") {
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

    // Final verification across all required questions
    const allUnanswered = questions.filter(
      (q) => q.required && answers[q.id] === undefined
    );
    if (allUnanswered.length > 0) {
      setUnansweredIds(new Set(allUnanswered.map((q) => q.id)));
      setErrorMessage(
        `Please complete all required survey questions before submitting (${allUnanswered.length} item(s) missing).`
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
            "Security verification failed. Your answers remain saved—please click Retry Submission."
        );
        setIsSubmitting(false);
        return;
      }

      const durationSeconds = getElapsedDurationSeconds();

      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answers,
          consentAgreed: ageConfirmed,
          durationSeconds,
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
            ? "Security check could not verify your session. Your answers remain safely saved—please click Retry Submission."
            : res.status === 422
            ? "You do not meet the eligibility criteria for this study."
            : res.status >= 500
            ? "A temporary server error occurred. Your answers are preserved—please click Submit again in a few seconds."
            : "Could not submit your response. Please check your answers and try again.";

        if (res.status === 429 && data?.error?.includes("Duplicate")) {
          try {
            localStorage.setItem(STORAGE_KEYS.ALREADY_SUBMITTED, "true");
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
      const snapshot = buildParticipantReflection(answers, durationSeconds);
      setCompletionCode(savedId);
      setReflection(snapshot);
      setAlreadySubmitted(true);
      setAlreadySubmittedId(savedId);
      try {
        localStorage.setItem(STORAGE_KEYS.ALREADY_SUBMITTED, "true");
        localStorage.setItem(STORAGE_KEYS.COMPLETED_ID, savedId);
        localStorage.setItem(STORAGE_KEYS.COMPLETED_REFLECTION, JSON.stringify(snapshot));
        localStorage.removeItem(STORAGE_KEYS.DRAFT);
        localStorage.removeItem(STORAGE_KEYS.STARTED_AT);
        sessionStorage.removeItem(STORAGE_KEYS.DRAFT);
        sessionStorage.removeItem(STORAGE_KEYS.STARTED_AT);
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

  const requiredQuestions = questions.filter((q) => q.required);
  const optionalQuestionsCount = Math.max(0, questions.length - requiredQuestions.length);
  const answeredRequiredCount = requiredQuestions.filter((q) => answers[q.id] !== undefined).length;
  const progressPercent =
    requiredQuestions.length > 0
      ? Math.round((answeredRequiredCount / requiredQuestions.length) * 100)
      : 0;

  return (
    <div className="min-h-screen py-2.5 sm:py-8 px-2.5 sm:px-6 lg:px-8 max-w-3xl mx-auto w-full flex flex-col justify-between">
      <div>
        {/* Academic Header */}
        <header className="border-b border-stone-300 pb-2.5 sm:pb-5 mb-3 sm:mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5 sm:gap-4">
          <div>
            <span className="text-[10px] sm:text-xs uppercase tracking-widest font-semibold text-stone-500">
              Research Survey
            </span>
            <h1 className="serif-title text-lg sm:text-2xl font-bold text-stone-900 leading-tight">
              AI Conversations &amp; Human Relationships
            </h1>
            <h3 className="serif-title font-bold text-stone-900 leading-tight text-xs sm:text-sm mt-0.5">
              Understanding how young adults interact with AI chatbots and handle relationships
            </h3>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-mono bg-stone-100 text-stone-700 py-0.5 px-2.5 rounded border border-stone-200 self-start sm:self-auto">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            100% Anonymous · Confidential
          </div>
        </header>

        {/* STAGE 1: Informed Consent & Inclusion */}
        {stage === "consent" && (
          <section className="paper-card rounded-lg p-3.5 sm:p-8 mb-4 sm:mb-6 border border-stone-300">
            <div className="border-b border-stone-200 pb-2 sm:pb-3 mb-2.5 sm:mb-4">
              <h2 className="serif-title text-base sm:text-xl font-bold text-stone-900">
                About This Survey &amp; Consent
              </h2>
              <p className="text-xs text-stone-600 mt-0.5">
                Age: 18–25 years (with AI chatbot experience) · ~4–5 minutes ·{" "}
                {questions.length > 0
                  ? optionalQuestionsCount > 0
                    ? `${requiredQuestions.length} required + ${optionalQuestionsCount} optional`
                    : `${requiredQuestions.length} questions`
                  : "28 required + 1 optional"}
              </p>
            </div>

            {alreadySubmitted && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs rounded p-3.5 mb-3">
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
              <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded p-3 mb-3 flex items-center justify-between gap-2">
                <span>{loadError}</span>
                <button
                  type="button"
                  onClick={fetchQuestions}
                  className="min-h-[44px] px-4 py-2 bg-rose-800 text-white rounded font-semibold hover:bg-rose-700 cursor-pointer flex-shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            <div className="space-y-2.5 sm:space-y-3.5 text-xs sm:text-sm text-stone-700 leading-snug sm:leading-relaxed">
              <p>
                <strong>Study Overview:</strong> This anonymous academic survey explores how young
                adults (aged 18–25) interact with conversational AI chatbots (such as ChatGPT,
                Gemini, Claude, Character.AI, or Replika) and how they handle everyday interpersonal
                conversations.
              </p>

              <div className="bg-stone-50 rounded p-2.5 sm:p-3.5 border border-stone-200 text-xs space-y-1 sm:space-y-1.5 text-stone-700">
                <div className="font-semibold text-stone-900 text-xs">
                  Voluntary Participation &amp; Privacy:
                </div>
                <p>
                  • <strong>No Personal Details:</strong> We do not ask for or store your name,
                  email, phone number, or address.
                </p>
                <p>
                  • <strong>Optional &amp; Required Items:</strong> Demographic gender is optional
                  and may be skipped; all research scale items are required to submit, though you
                  may exit at any time before submitting.
                </p>
                <p>
                  • <strong>Anonymity:</strong> Your answers stay private, and your network check uses
                  an anonymous one-way code (never storing your IP address) to prevent duplicate entries.
                </p>
              </div>

              <div ref={consentBoxRef} className="pt-0.5 sm:pt-1">
                <label
                  className={`flex items-start gap-3 cursor-pointer select-none bg-stone-50 p-3 sm:p-3.5 min-h-[48px] rounded border transition ${
                    consentHighlight && !ageConfirmed
                      ? "border-rose-500 ring-2 ring-rose-200"
                      : "border-stone-200 hover:border-stone-400"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={ageConfirmed}
                    onChange={(e) => {
                      setAgeConfirmed(e.target.checked);
                      if (e.target.checked) setConsentHighlight(false);
                      setErrorMessage(null);
                    }}
                    className="mt-0.5 h-6 w-6 rounded border-stone-400 text-stone-900 focus:ring-stone-500 cursor-pointer flex-shrink-0"
                  />
                  <span className="text-xs text-stone-800 font-medium leading-normal">
                    I confirm that I am between <strong>18 and 25 years old</strong>, have prior
                    experience using conversational AI chatbots, and consent to the anonymous use of
                    my responses for academic research and publication.
                  </span>
                </label>
              </div>

              {/* Google reCAPTCHA v3 Security Badge & Terms */}
              <div className="pt-1 sm:pt-2">
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-stone-600">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>Protected by Google reCAPTCHA v3</span>
                </div>
                <p className="text-[11px] text-stone-600 mt-0.5 leading-snug">
                  This site is protected by reCAPTCHA and the Google{" "}
                  <a
                    href="https://policies.google.com/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline text-stone-700 hover:text-stone-950"
                  >
                    Privacy Policy
                  </a>{" "}
                  and{" "}
                  <a
                    href="https://policies.google.com/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline text-stone-700 hover:text-stone-950"
                  >
                    Terms of Service
                  </a>{" "}
                  apply.
                </p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded p-2.5 mt-1.5"
                >
                  {errorMessage}
                </div>
              )}

              <div className="pt-1 sm:pt-2">
                <button
                  type="button"
                  onClick={handleStartSurvey}
                  disabled={isLoadingQuestions || alreadySubmitted}
                  aria-disabled={!ageConfirmed || isLoadingQuestions || alreadySubmitted}
                  className={`w-full min-h-[44px] py-2.5 sm:py-3 text-sm font-semibold rounded-md shadow-sm transition-all ${
                    isLoadingQuestions || alreadySubmitted
                      ? "bg-stone-200 text-stone-600 cursor-not-allowed"
                      : ageConfirmed
                      ? "bg-stone-900 text-white hover:bg-stone-800 cursor-pointer active:scale-[0.99]"
                      : "bg-stone-200 text-stone-700 hover:bg-stone-300 cursor-pointer"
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
              <div className="flex justify-between items-center text-xs font-mono text-stone-700 mb-1.5 gap-2">
                <span className="font-semibold text-stone-900">
                  Part {currentSectionIndex + 1} of {sections.length} ·{" "}
                  {currentSection.title
                    .replace(/^(?:Part\s*\d+\s*:\s*|\d+\.\s*)/i, "")
                    .split("(")[0]
                    .trim()}
                </span>
                <span className="font-semibold flex-shrink-0">
                  {answeredRequiredCount}/{requiredQuestions.length} required ({progressPercent}%)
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
                  <p className="text-xs sm:text-sm text-stone-600 mt-1">
                    {currentSection.description}
                  </p>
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
                          {!q.required && (
                            <span className="text-[11px] font-mono text-stone-500 bg-stone-100 px-2 py-0.5 rounded">
                              Optional
                            </span>
                          )}
                          {isActiveFocus && q.required && (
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

                            {/* Endpoint & Midpoint Labels */}
                            <div className="grid grid-cols-3 items-start gap-1.5 text-[11px] text-stone-600 pt-0.5">
                              <span className="font-medium leading-tight">
                                1 = {q.options[0]?.label.replace(/^\d+\s*-\s*/, "")}
                              </span>
                              <span className="font-medium text-center leading-tight text-stone-700">
                                {q.options.length % 2 === 1
                                  ? `${q.options[Math.floor(q.options.length / 2)]?.value} = ${q.options[
                                      Math.floor(q.options.length / 2)
                                    ]?.label.replace(/^\d+\s*-\s*/, "")}`
                                  : ""}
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
                                <span className="text-stone-500 text-[11px] font-mono">
                                  Tap a number (1–{q.scaleMax})
                                </span>
                              )}
                            </div>
                          </div>
                        ) : q.id === "demo_age" ? (
                          <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 sm:gap-2.5">
                            {q.options.map((opt) => {
                              const selected = selectedVal === opt.value;
                              const isBoundary =
                                opt.value === "Under 18" || opt.value === "Over 25";
                              return (
                                <button
                                  type="button"
                                  key={opt.value}
                                  onClick={() => handleAnswerChange(q.id, opt.value)}
                                  className={`min-w-0 min-h-[44px] sm:min-h-[48px] py-2 rounded-lg text-xs sm:text-sm transition-all font-semibold select-none cursor-pointer active:scale-95 ${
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
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {q.options.map((opt) => {
                              const selected = selectedVal === opt.value;
                              return (
                                <button
                                  type="button"
                                  key={opt.value}
                                  onClick={() => handleAnswerChange(q.id, opt.value)}
                                  className={`w-full min-h-[44px] sm:min-h-[48px] text-left px-3.5 py-2.5 rounded-lg text-xs sm:text-sm transition-all font-medium flex items-center justify-between gap-2 border cursor-pointer select-none active:scale-[0.99] ${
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
                className="bg-rose-50 border border-rose-300 text-rose-900 text-xs rounded-lg p-3.5 leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <strong>Error:</strong> {errorMessage}
                </div>
                {currentSectionIndex === sections.length - 1 &&
                  unansweredIds.size === 0 &&
                  !errorMessage.startsWith("Eligibility Notice") && (
                    <button
                      type="button"
                      onClick={() => handleSubmit()}
                      disabled={isSubmitting}
                      className="min-h-[44px] px-4 py-2 rounded bg-rose-800 hover:bg-rose-700 text-white font-semibold text-xs whitespace-nowrap cursor-pointer flex-shrink-0"
                    >
                      {isSubmitting ? "Retrying..." : "Retry Submission"}
                    </button>
                  )}
              </div>
            )}

            {/* Bottom Navigation Buttons */}
            <div
              id="section-nav-actions"
              className="scroll-mt-20 flex items-center justify-between gap-3 pt-2 pb-6"
            >
              {currentSectionIndex > 0 ? (
                <button
                  type="button"
                  onClick={handlePrevSection}
                  className="min-h-[44px] min-w-[88px] px-4 py-2.5 border border-stone-300 rounded text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 active:scale-95 transition cursor-pointer"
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
                  className="min-h-[44px] px-6 py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded text-xs font-semibold shadow transition active:scale-95 cursor-pointer ml-auto"
                >
                  Continue to Part {currentSectionIndex + 2} →
                </button>
              ) : (
                <button
                  key="btn-submit-survey"
                  type="button"
                  onClick={handleSubmit}
                  disabled={isSubmitting}
                  className={`min-h-[44px] px-6 py-2.5 rounded text-xs font-semibold shadow transition active:scale-95 cursor-pointer ml-auto ${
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

        {/* STAGE 3: Neutral Academic Completion & Debriefing Confirmation */}
        {stage === "success" && (
          <section className="paper-card rounded-lg p-6 sm:p-10 border border-stone-300 space-y-5 my-4 sm:my-6 text-center">
            <div className="w-12 h-12 bg-emerald-100 text-emerald-800 rounded-full flex items-center justify-center mx-auto text-xl font-bold">
              ✓
            </div>

            <div className="space-y-2">
              <h2 className="serif-title text-xl sm:text-2xl font-bold text-stone-900">
                Thank You for Completing the Study
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                Your anonymous responses have been recorded safely. Thank you for contributing to
                academic research on conversational AI usage and everyday interpersonal
                communication.
              </p>
            </div>

            {reflection && (
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 sm:p-5 text-left space-y-3.5 max-w-lg mx-auto">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-2.5">
                  <span className="text-[10px] font-mono uppercase tracking-wider font-semibold text-stone-500">
                    Your Study Snapshot
                  </span>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-stone-900 text-white">
                    {reflection.archetype}
                  </span>
                </div>

                <h3 className="serif-title text-sm sm:text-base font-bold text-stone-950">
                  {reflection.headline}
                </h3>

                <p className="text-xs sm:text-sm text-stone-800 leading-relaxed">
                  {reflection.summary}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {reflection.highlights.map((item) => (
                    <div
                      key={item.label}
                      className="bg-white border border-stone-200 rounded-lg px-3 py-2"
                    >
                      <span className="block text-[10px] uppercase tracking-wide text-stone-500 font-medium">
                        {item.label}
                      </span>
                      <span className="block text-xs font-semibold text-stone-900 mt-0.5 truncate">
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="bg-amber-50/70 border-l-2 border-stone-700 px-3 py-2 rounded-r text-xs text-stone-700 leading-relaxed">
                  {reflection.takeawayTip}
                </div>

                <p className="text-[11px] text-stone-500 leading-snug">
                  This reflection is a brief, non-clinical snapshot generated strictly to thank you
                  for participating—no clinical or diagnostic assessment is performed.
                </p>
              </div>
            )}

            {completionCode && (
              <div className="bg-stone-50 border border-stone-200 rounded p-3 max-w-xs mx-auto text-xs font-mono text-stone-700">
                <span className="text-stone-400 block text-[9px] uppercase tracking-wider">
                  Confirmation Reference
                </span>
                <span className="text-sm font-bold text-stone-900 mt-0.5 block tracking-wider">
                  {completionCode}
                </span>
              </div>
            )}

            <div className="text-xs text-stone-500 max-w-md mx-auto leading-relaxed pt-1">
              In accordance with research integrity guidelines, only one submission per participant
              is accepted. If you have any questions about this study, please visit{" "}
              <Link href="/about" className="underline text-stone-800 hover:text-stone-950">
                About &amp; Contact
              </Link>
              .
            </div>

            <p className="text-[11px] text-stone-400 pt-1">
              You may now safely close this browser window or tab.
            </p>
          </section>
        )}
      </div>

      {/* Minimal Academic Footer with About, Privacy Policy & Contact */}
      <SiteFooter />
    </div>
  );
}
