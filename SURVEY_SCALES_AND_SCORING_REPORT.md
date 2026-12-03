# Survey Scales, Questionnaires & Scoring Calculations Report (Updated Pre-Launch Schema)

This document reflects the exact scales, questionnaire types, question counts, item wording, eligibility gates, scoring formulas, admin metrics, and SPSS/R CSV export columns implemented in the current codebase (`lib/questions.ts`, `lib/scoring.ts`, `lib/validation.ts`, `scripts/seed.mjs`, `app/page.tsx`, `app/api/submit/route.ts`, `app/api/admin/metrics/route.ts`, `app/api/admin/export/route.ts`, and `app/admin/page.tsx`).

---

## 1. Survey Structure Summary

- **Total Sections (Parts):** `4` (`demo`, `aicds`, `mspss`, `dutch`)
- **Total Active Questions:** `29` (`28` required + `1` optional `demo_gender`, all `type: "radio"`)
- **Informed Consent Gate:** Explicit `consentAgreed === true` required before starting and verified server-side; persisted in `responses_collection` (`consentAgreed`, `consentTimestamp`).
- **Completion Duration Telemetry:** Elapsed `durationSeconds` tracked via `sessionStorage` (`iit_survey_started_at`) from clicking `"Begin Survey →"` to submission; values `< 45s` are flagged as `isSpeeder` in the admin dashboard.
- **Participant Completion Screen:** Neutral non-clinical confirmation page (*"Thank You for Completing the Study"* + Confirmation ID). No diagnostic scores or cutoffs are shown to participants.

| Part | Section ID | UI Title (`lib/questions.ts`) | Academic Instrument | Scale Type | Items | Question IDs | Scored? |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| **Part 1** | `demo` | Part 1: General Background | Demographic, Eligibility & Moderator Questionnaire | Categorical Multiple-Choice (`radio`) | **8** (`7` req, `1` opt) | `demo_age`, `demo_gender` *(opt)*, `demo_status`, `demo_platform`, `demo_purpose`, `demo_freq`, `demo_hours`, `demo_rel` | No (Demographics, Moderators & Inclusion Gates) |
| **Part 2** | `aicds` | Part 2: Your AI Chatbot Habits | Artificial Intelligence Chatbot Dependence Scale (AICDS — Zhang et al., 2025) | **7-point Likert** (`1–7`) | **8** | `aicds_1` – `aicds_8` | Yes (`8–56`) |
| **Part 3** | `mspss` | Part 3: Comfort & Emotional Support from AI | Adapted MSPSS (Zimet et al., 1988 — Significant Other Subscale) + Attention Check | **7-point Likert** (`1–7`) | **5** (`4` scale + `1` check) | `mspss_1`, `mspss_2`, `attention_check`, `mspss_3`, `mspss_4` | MSPSS Yes (`4–28`); `attention_check` filters invalid rows |
| **Part 4** | `dutch` | Part 4: Handling Everyday Disagreements | Dutch Test for Conflict Handling (DUTCH — De Dreu et al., 2001) | **5-point Likert** (`1–5`) | **8** (`4` + `4`) | `dutch_1`–`dutch_4` (Avoiding)<br>`dutch_5`–`dutch_8` (Problem Solving) | Yes (`4–20` per subscale, kept separate) |
| **Total** | — | — | — | — | **29** | — | **20 scored items + 1 attention check + 8 demographic items** |

---

## 2. Detailed Questionnaires, Eligibility Gates & Items

### Part 1: General Background (`sectionId: "demo"`, 8 Items)
- **Inclusion / Exclusion Gates (`lib/validation.ts` & `app/page.tsx`):**
  - **Age (`demo_age`):** `"Under 18"` and `"Over 25"` rejected (`HTTP 422`). Eligible: `"18"`–`"25"`.
  - **Prior AI Chatbot Experience (`demo_freq`, `demo_hours`):** `demo_freq === "Never"` or `demo_hours === "0 hours (Never)"` rejected (`HTTP 422`).
- **Optional Field:** `demo_gender` has `required: false`; omitted/blank values bypass option-whitelist checks cleanly.

| Order | ID | Question Text | Exact Allowed Options |
| :---: | :--- | :--- | :--- |
| `1` | `demo_age` | What is your current age? (Target age group: 18–25 years) | `Under 18`, `18`–`25`, `Over 25` |
| `2` | `demo_gender` | What is your gender? (Optional) | `Male`, `Female`, `Non-binary / Other`, `Prefer not to say` |
| `3` | `demo_status` | What is your current educational or occupational status? | `Undergraduate`, `Postgraduate`, `Employed`, `Other` |
| `4` | `demo_platform` | Which AI chatbot platform do you use most frequently? | `ChatGPT`, `Gemini`, `Claude`, `Copilot`, `Character.AI`, `Replika`, `Other` |
| `5` | `demo_purpose` | What is your primary purpose for using an AI chatbot? | `Academic/Work`, `Information/Problem-Solving`, `Personal Advice`, `Emotional Support/Companionship`, `Entertainment`, `Other` |
| `6` | `demo_freq` | How often do you interact with AI chatbots (e.g., ChatGPT, Gemini, Character.AI, Replika)? | `Never` *(excluded)*, `Rarely (Monthly)`, `Occasionally (Weekly)`, `Daily`, `Multiple times a day` |
| `7` | `demo_hours` | On average, how many hours per week do you spend chatting with an AI chatbot? | `0 hours (Never)` *(excluded)*, `Less than 1 hour`, `1-3 hours`, `4-7 hours`, `8-14 hours`, `15+ hours` |
| `8` | `demo_rel` | Which of the following best describes your relationship status? | `Single`, `In a committed relationship`, `Married`, `Other` |

---

### Part 2: Your AI Chatbot Habits — AICDS (`sectionId: "aicds"`, 8 Items)
- **Scale:** 7-point Likert (`1 - Strongly Disagree` to `7 - Strongly Agree`).
- **Items (`order: 10–17`):** Standardized on `"my primary AI chatbot"` phrasing (`aicds_1`–`aicds_8`).

---

### Part 3: Comfort & Emotional Support from AI — Adapted MSPSS + Attention Check (`sectionId: "mspss"`, 5 Items)
- **Section Prompt:** `"Think about the AI chatbot you use most often when answering these questions:"`
- **Scale:** Standardized 7-point Likert (`1 - Strongly Disagree` to `7 - Strongly Agree`).
- **Items (`order: 20–24`):**
  - `mspss_1` (`20`), `mspss_2` (`21`)
  - `attention_check` (`22`): `"To confirm you are reading carefully, please select '4 - Neutral' for this statement."`
  - `mspss_3` (`23`), `mspss_4` (`24`)

---

### Part 4: Handling Everyday Disagreements — DUTCH (`sectionId: "dutch"`, 8 Items)
- **Section Prompt:** `"Think about how you typically handle disagreements or friction with your real-life friends, family, or romantic partners:"`
- **Scale:** 5-point Likert (`1 - Not at all`, `2 - Slightly`, `3 - Moderately`, `4 - Considerably`, `5 - Very much`).
- **Subscale A — Avoiding (`order: 30–33`):** `dutch_1`–`dutch_4`
- **Subscale B — Problem Solving (`order: 34–37`):** `dutch_5`–`dutch_8`

---

## 3. Scoring Formulas & Admin Calculations (`lib/scoring.ts`, `app/api/admin/metrics/route.ts`)

All scoring runs exclusively server-side for the admin dashboard preview. Formal hypothesis tests in SPSS/R must use **continuous composite scores** (analyzing **Avoiding** and **Problem Solving** in two separate regression models).

- **Attention Check Filter:** `isFailedCheck = (attnVal !== undefined && attnVal !== null && attnVal !== "" && attnVal !== "pass" && Number(attnVal) !== 4)`
- **AICDS Score (`8–56`):** $\sum_{i=1}^{8} \text{aicds\_}i$ (`isHighDependence = aicds >= 35`)
- **Validation Score (`4–28`):** $\sum_{i=1}^{4} \text{mspss\_}i$ (`isHighValidation = validation >= 18`)
- **DUTCH Avoidance (`4–20`):** $\sum_{i=1}^{4} \text{dutch\_}i$ (`isHighAvoidance = avoidance >= 14`)
- **DUTCH Collaboration (`4–20`):** $\sum_{i=5}^{8} \text{dutch\_}i$ (`isLowCollab = collab <= 10`)
- **Admin Dashboard Summary Means (computed across `!isFailedCheck` valid submissions):**
  - `averageAicds`, `averageValidation`, `averageAvoidance`, `averageCollab` (rounded to 1 decimal place).
  - Informal badge preview counts/percentages: `HIGH_TARGET_MATCH`, `MODERATE_MATCH`, `BASELINE_LOW_MATCH`.

---

## 4. SPSS / R CSV Export Columns (`app/api/admin/export/route.ts`)

Exports raw, unscored responses sorted descending (`submittedAt: -1, _id: -1`) across **35 columns**:

```text
Response_ID, Submitted_At_UTC, reCAPTCHA_Score, consent_agreed, duration_seconds, is_failed_check,
demo_age, demo_gender, demo_status, demo_platform, demo_purpose, demo_freq, demo_hours, demo_rel,
aicds_1, aicds_2, aicds_3, aicds_4, aicds_5, aicds_6, aicds_7, aicds_8,
mspss_1, mspss_2, attention_check, mspss_3, mspss_4,
dutch_1, dutch_2, dutch_3, dutch_4, dutch_5, dutch_6, dutch_7, dutch_8
```
