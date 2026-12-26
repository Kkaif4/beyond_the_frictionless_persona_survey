"use client";

import React, { useState } from "react";

/**
 * Minimal inquiry form allowing participants to reach the study coordinator without exposing personal emails.
 */
export function ContactForm() {
  const [replyTo, setReplyTo] = useState("");
  const [message, setMessage] = useState("");
  const [hp, setHp] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setStatus(null);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, replyTo, _hp: hp }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setStatus({
          ok: false,
          text:
            data?.error ||
            "Unable to send your message right now. Please try again.",
        });
        return;
      }
      setMessage("");
      setReplyTo("");
      setStatus({
        ok: true,
        text:
          data.message ||
          "Your inquiry has been recorded for the study coordinator.",
      });
    } catch {
      setStatus({
        ok: false,
        text: "Network error while sending message. Please try again.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-3 pt-3 border-t border-stone-200 space-y-2.5"
    >
      <input
        type="text"
        value={hp}
        onChange={(e) => setHp(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />
      <div>
        <label
          htmlFor="contact-message"
          className="block text-xs font-semibold text-stone-800 mb-1"
        >
          Send a queries / question to the coordinator
        </label>
        <textarea
          id="contact-message"
          rows={3}
          required
          minLength={10}
          maxLength={1500}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Ask about eligibility, data privacy, or technical issues (no personal info required)..."
          className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-700"
        />
      </div>
      <div>
        <label
          htmlFor="contact-reply"
          className="block text-xs font-medium text-stone-700 mb-1"
        >
          Optional reply email (only if you want a response)
        </label>
        <input
          id="contact-reply"
          type="email"
          maxLength={120}
          value={replyTo}
          onChange={(e) => setReplyTo(e.target.value)}
          placeholder="you@example.com (optional)"
          className="w-full min-h-[44px] rounded-md border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-700"
        />
      </div>
      {status && (
        <div
          role="alert"
          className={`text-xs rounded p-2.5 border ${
            status.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {status.text}
        </div>
      )}
      <button
        type="submit"
        disabled={submitting}
        className="min-h-[44px] px-4 py-2 rounded-md bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60"
      >
        {submitting ? "Sending..." : "Send Message"}
      </button>
    </form>
  );
}
