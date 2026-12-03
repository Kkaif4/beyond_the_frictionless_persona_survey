import { standardQuestions } from "@/lib/questions";

export interface ValidationResult {
  valid: boolean;
  error?: string;
  status?: number;
  sanitizedAnswers?: Record<string, string | number>;
}

const QUESTION_MAP = new Map(standardQuestions.map((q) => [q.id, q]));

/**
 * Strictly validate and sanitize survey answers against the canonical 24-item schema.
 * Prevents partial/empty spam, NoSQL injection, prototype pollution, and out-of-range scores.
 */
export function validateSurveyPayload(rawAnswers: unknown): ValidationResult {
  if (!rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) {
    return {
      valid: false,
      status: 400,
      error: "Invalid submission format. Please complete the survey form and try again.",
    };
  }

  const input = rawAnswers as Record<string, unknown>;
  const sanitized: Record<string, string | number> = Object.create(null);
  const missingQuestions: string[] = [];

  for (const question of standardQuestions) {
    const rawVal = Object.prototype.hasOwnProperty.call(input, question.id)
      ? input[question.id]
      : undefined;

    if (rawVal === undefined || rawVal === null || rawVal === "") {
      if (question.required) {
        missingQuestions.push(`#${question.order}`);
      }
      continue;
    }

    // Match against the exact allowed option values
    let matchedValue: string | number | undefined;

    if (question.scaleMin !== undefined && question.scaleMax !== undefined) {
      const numVal = typeof rawVal === "number" ? rawVal : Number(rawVal);
      if (
        Number.isInteger(numVal) &&
        numVal >= question.scaleMin &&
        numVal <= question.scaleMax
      ) {
        matchedValue = numVal;
      }
    } else {
      const strVal = typeof rawVal === "string" ? rawVal : String(rawVal);
      const foundOption = question.options.find((opt) => String(opt.value) === strVal);
      if (foundOption) {
        matchedValue = foundOption.value;
      }
    }

    if (matchedValue === undefined) {
      return {
        valid: false,
        status: 400,
        error: `Invalid answer provided for Question #${question.order}. Please select a valid option from the choices shown.`,
      };
    }

    sanitized[question.id] = matchedValue;
  }

  if (missingQuestions.length > 0) {
    const preview = missingQuestions.slice(0, 5).join(", ");
    const extra = missingQuestions.length > 5 ? ` and ${missingQuestions.length - 5} more` : "";
    return {
      valid: false,
      status: 400,
      error: `Please answer all required questions before submitting (missing: ${preview}${extra}).`,
    };
  }

  // Inclusion Criteria Check: 18–25 years old
  const ageValue = sanitized["demo_age"];
  if (ageValue === "Under 18" || ageValue === "Over 25") {
    return {
      valid: false,
      status: 422,
      error:
        "Eligibility Notice: This research study is limited to participants aged 18 to 25. Thank you for your interest!",
    };
  }

  // Optional attention check pass-through if ever added in DB
  if (Object.prototype.hasOwnProperty.call(input, "attention_check")) {
    const attn = input["attention_check"];
    if (typeof attn === "number" || typeof attn === "string") {
      sanitized["attention_check"] = attn;
    }
  }

  // Convert null-prototype object to plain object for MongoDB serialization
  const plainSanitized: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(sanitized)) {
    if (QUESTION_MAP.has(k) || k === "attention_check") {
      plainSanitized[k] = v;
    }
  }

  return {
    valid: true,
    sanitizedAnswers: plainSanitized,
  };
}

/**
 * Validate client-generated fingerprint format.
 */
export function validateFingerprint(fp: unknown): string | null {
  if (typeof fp !== "string") return null;
  const trimmed = fp.trim();
  if (trimmed.length < 6 || trimmed.length > 128) return null;
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return null;
  return trimmed;
}
