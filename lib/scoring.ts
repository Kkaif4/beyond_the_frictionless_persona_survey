export interface ScaleScores {
  aicds: number;
  maxAicds: number;
  isHighDependence: boolean;
  validation: number;
  maxValidation: number;
  isHighValidation: boolean;
  avoidance: number;
  maxAvoidance: number;
  isHighAvoidance: boolean;
  collab: number;
  maxCollab: number;
  isLowCollab: boolean;
}

export type ProfileBadge =
  | "HIGH_TARGET_MATCH"
  | "MODERATE_MATCH"
  | "BASELINE_LOW_MATCH"
  | "INVALID";

export interface ScoredResult {
  isFailedCheck: boolean;
  scores: ScaleScores;
  profileBadge: ProfileBadge;
  profileLabel: string;
  profileColor: "red" | "yellow" | "green" | "gray";
}

export interface ScoredSubmission extends ScoredResult {
  responseId: string;
  submittedAt: string;
  answers: Record<string, any>;
  anonymizedHashSnippet?: string;
  consentAgreed?: boolean;
  durationSeconds?: number | null;
  isSpeeder?: boolean;
}

/**
 * Calculate psychological scale sums, thresholds, and informal dashboard profile badge
 * from a respondent's answer map. (Admin dashboard use only.)
 */
export function calculateScores(answers: Record<string, any>): ScoredResult {
  // 1. Attention Check Filter: coerce numeric strings cleanly (e.g., "4" -> 4)
  const attnVal = answers.attention_check;
  const isFailedCheck =
    attnVal !== undefined &&
    attnVal !== null &&
    attnVal !== "" &&
    attnVal !== "pass" &&
    Number(attnVal) !== 4;

  // 2. AICDS (Dependence) Score: Sum 8 questions (Max 56). Threshold: Score >= 35 is High Dependence
  const aicdsItems = [1, 2, 3, 4, 5, 6, 7, 8].map(
    (i) => Number(answers[`aicds_${i}`]) || 0
  );
  const aicdsScore = aicdsItems.reduce((a, b) => a + b, 0);
  const isHighDependence = aicdsScore >= 35;

  // 3. Validation Score: Sum 4 MSPSS items (Max 28). Threshold: Score >= 18 is High Validation
  const mspssItems = [1, 2, 3, 4].map((i) => Number(answers[`mspss_${i}`]) || 0);
  const validationScore = mspssItems.reduce((a, b) => a + b, 0);
  const isHighValidation = validationScore >= 18;

  // 4. DUTCH Avoidance Score: Sum 4 avoidance items (Max 20). Threshold: Score >= 14 is High Avoidance
  const avoidanceItems = [1, 2, 3, 4].map(
    (i) => Number(answers[`dutch_${i}`]) || 0
  );
  const avoidanceScore = avoidanceItems.reduce((a, b) => a + b, 0);
  const isHighAvoidance = avoidanceScore >= 14;

  // 5. DUTCH Problem-Solving Score: Sum 4 collaboration items (Max 20). Threshold: Score <= 10 is Low Collaboration
  const collabItems = [5, 6, 7, 8].map(
    (i) => Number(answers[`dutch_${i}`]) || 0
  );
  const collabScore = collabItems.reduce((a, b) => a + b, 0);
  const isLowCollab = collabScore <= 10;

  let profileBadge: ProfileBadge = "BASELINE_LOW_MATCH";
  let profileLabel = "Baseline / Low Match";
  let profileColor: ScoredResult["profileColor"] = "green";

  if (isFailedCheck) {
    profileBadge = "INVALID";
    profileLabel = "Invalid / Failed Check";
    profileColor = "gray";
  } else if (isHighDependence && isHighAvoidance) {
    profileBadge = "HIGH_TARGET_MATCH";
    profileLabel = "High Target Match";
    profileColor = "red";
  } else if (isHighDependence || isHighAvoidance) {
    profileBadge = "MODERATE_MATCH";
    profileLabel = "Moderate Match";
    profileColor = "yellow";
  }

  return {
    isFailedCheck,
    scores: {
      aicds: aicdsScore,
      maxAicds: 56,
      isHighDependence,
      validation: validationScore,
      maxValidation: 28,
      isHighValidation,
      avoidance: avoidanceScore,
      maxAvoidance: 20,
      isHighAvoidance,
      collab: collabScore,
      maxCollab: 20,
      isLowCollab,
    },
    profileBadge,
    profileLabel,
    profileColor,
  };
}

export function scoreSubmission(record: any): ScoredSubmission {
  const answers = record.answers || {};
  const scored = calculateScores(answers);
  const durationSeconds =
    typeof record.durationSeconds === "number" ? record.durationSeconds : null;

  return {
    responseId: record.responseId || "RES-ANON",
    submittedAt: record.submittedAt
      ? new Date(record.submittedAt).toISOString()
      : "",
    answers,
    anonymizedHashSnippet:
      record.anonymizedHashSnippet || record.ipHashPreview || "••••••••",
    consentAgreed: Boolean(record.consentAgreed),
    durationSeconds,
    isSpeeder: durationSeconds !== null && durationSeconds < 45,
    ...scored,
  };
}
