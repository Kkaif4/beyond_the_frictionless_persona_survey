# Production Security & Readiness Audit Report

**Project:** Beyond the Frictionless Persona — Academic Research Survey Platform  
**Audit Date:** 2026-12-03  
**Build Status:** Production Verified (`npx tsc --noEmit && npm run build` passed, exit code 0)

---

## 1. Vulnerabilities Identified & Remediated

### 1.1 Critical: Production reCAPTCHA v3 Bypass Removed
- **Previous Risk:** `verifyRecaptchaToken` in `lib/security.ts` allowed dummy tokens (`"XXXX.DUMMY.TOKEN.XXXX"`, `test_*`) to pass verification unconditionally regardless of `NODE_ENV`. `app/page.tsx` also fell back to sending `"XXXX.DUMMY.TOKEN.XXXX"` if `grecaptcha` failed.
- **Remediation:**
  - Removed all dummy token bypasses in production (`lib/security.ts`). Any bypass is strictly restricted to `NODE_ENV === "development"` when `RECAPTCHA_DEV_BYPASS=true` or using placeholder keys.
  - Added `AbortSignal.timeout(5000)` to Google `siteverify` requests, `data.action === "submit_survey"` validation, and minimum score enforcement (`RECAPTCHA_MIN_SCORE`, default `0.5`).
  - Client (`app/page.tsx`) now halts submission and surfaces an explicit error if `window.grecaptcha` fails to load (e.g., due to ad-blockers or network issues).

### 1.2 High: Hardcoded Database Credentials Removed from Source Code
- **Previous Risk:** `lib/mongodb.ts`, `scripts/seed.mjs`, and `scripts/seed_responses.mjs` contained a fallback MongoDB Atlas URI with credentials in source code.
- **Remediation:**
  - Removed hardcoded connection strings from `lib/mongodb.ts`, `scripts/seed.mjs`, and `scripts/seed_responses.mjs`. All database connections now strictly require `process.env.DATABASE_URI`.
  - Removed `NODE_ENV="development"` from `.env.local` so production builds run strictly in production mode.
  - **Action Required Before Launch:** Because the previous MongoDB URI (`Admin:mongodbPASS`) existed in earlier git commits (`f384943`–`4b3557b`), **rotate the MongoDB Atlas database user password** before publishing the survey if the GitHub repository is public.

### 1.3 High: Strict Server-Side Input Validation & Injection Prevention
- **Previous Risk:** `POST /api/submit` accepted arbitrary objects inside `answers` without checking question completeness, allowed option ranges, or payload size.
- **Remediation:**
  - Created `lib/validation.ts` (`validateSurveyPayload`, `validateFingerprint`).
  - Every submission is validated against the canonical 24-item schema (`standardQuestions`): all required items must be present, Likert values must be exact integers within `[1, 7]` (AICDS/MSPSS) or `[1, 5]` (DUTCH), and categorical values must match exact allowlisted options.
  - Unknown keys, prototype-pollution keys, and MongoDB `$` operator objects are stripped by building a clean `plainSanitized` object.
  - Added a 16 KB (`MAX_BODY_BYTES`) request body size limit in `app/api/submit/route.ts`.

### 1.4 High: Multi-Layer Anti-Spam & Bot Protection
- **Duplicate Submission Lock (`integrity_collection`):** Computes `hashIntegrity(clientIp, fingerprint)` via SHA-256 with `HASH_SALT` and enforces a unique index `{ hash: 1 }` to return HTTP `429` on duplicate attempts.
- **MongoDB-Backed Sliding-Window Rate Limiter (`rate_limits_collection`):** Implemented `checkRateLimit()` in `lib/security.ts` using hashed IP keys (`hashRateLimitKey`) and a MongoDB TTL index (`expiresAt`, `expireAfterSeconds: 0`).
  - `POST /api/submit`: Max **10 submissions per IP per 15 minutes** (prevents fingerprint-rotating bot floods while accommodating shared campus NAT Wi-Fi).
  - `POST /api/admin/login`: Max **5 failed attempts per IP per 15 minutes** (brute-force protection).
- **Honeypot Trap:** Added an invisible, off-screen `_hp` field in `app/page.tsx`; any automated bot populating it is rejected with HTTP `400`.
- **Enhanced Device Fingerprinting:** Added deterministic HTML5 Canvas 2D signature + hardware attributes in `app/page.tsx` (zero PII) alongside client-side `localStorage` completion detection.

### 1.5 High: Admin Session Hardening, XSS & CSV Formula Injection Protection
- **HMAC-SHA256 Signed Session Tokens (`lib/security.ts`):** Replaced static SHA-256 tokens with 24-hour expiring HMAC-SHA256 tokens verified using `crypto.timingSafeEqual`. Password verification (`verifyAdminPassword`) also uses `crypto.timingSafeEqual` on SHA-256 digests.
- **Cookie & Header Security:** `admin_session` cookie is now `httpOnly: true`, `sameSite: "lax"`, `maxAge: 86400`, with `secure` enabled automatically on HTTPS.
- **Token Leakage Prevention:** Removed `?token=` from client requests in `app/admin/page.tsx` and `public/admin.html`. Metrics and CSV exports now authenticate via `Authorization: Bearer <token>` headers and download CSVs via `Blob` URLs; tokens are stored in `sessionStorage` rather than `localStorage`.
- **XSS & CSV Formula Injection:** `public/admin.html` escapes rendered values via `escapeHtml()`. `app/api/admin/export/route.ts` prefixes values starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'` before CSV quoting.

### 1.6 Data Loss Prevention & Atomic Persistence
- **Connection Resilience (`lib/mongodb.ts`):** Configured `maxPoolSize: 10`, `serverSelectionTimeoutMS: 5000`, `socketTimeoutMS: 15000`, `retryWrites: true`, `w: "majority"`, and clears cached connection promise on failure so transient outages recover cleanly.
- **Write Rollback Guard (`app/api/submit/route.ts`):** Both `integrity_collection` and `responses_collection` writes use `{ writeConcern: { w: "majority" } }`. If `responsesCol.insertOne` fails, the newly inserted hash in `integrityCol` is immediately deleted so the participant is not falsely locked out and can retry without losing their data.

### 1.7 HTTP Security Headers (`next.config.mjs`)
- Disabled `X-Powered-By` (`poweredByHeader: false`).
- Configured headers on all routes (`/(.*)`):
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `X-XSS-Protection: 1; mode=block`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`

---

## 2. Participant Score Summary & Error Handling

- **Shared Scoring Engine (`lib/scoring.ts`):** `calculateScores()` computes participant scale sums for AICDS (`/56`), MSPSS Emotional Support (`/28`), DUTCH Avoidance (`/20`), and DUTCH Collaboration (`/20`).
- **Post-Submission Score Screen (`app/page.tsx`):** Upon successful submission, participants immediately see their confirmation ID and a clear 4-card breakdown of their personal scores with progress bars and plain-language interpretations.
- **User-Facing Error Handling:**
  - Question load failures display an explicit error banner with a **Retry** button.
  - Incomplete sections highlight unanswered items in rose borders and scroll directly to the first missing question.
  - Early age screening (`Under 18` / `Over 25`) notifies ineligible users on Part 1 before completing the rest of the survey.
  - Submission errors safely parse server responses and show actionable guidance for HTTP `400`, `403`, `422`, `429`, `500+`, reCAPTCHA blocking, and network drops (preserving form answers in state so users can retry without re-entering data).

---

## 3. Live Verification Results (Production Build)

Executed against `npm run start` (production build) via `node scripts/verify.mjs` and `curl -sI`:

| Check | Result |
|---|---|
| `npx tsc --noEmit && npm run build` | Passed (exit code `0`) |
| `GET /api/questions` | `200 OK` (4 sections, 24 questions from MongoDB) |
| Honeypot trap (`_hp` populated) | Rejected (`400`) |
| Incomplete answers payload | Rejected (`400`) |
| Out-of-range Likert value (`999`) | Rejected (`400`) |
| Age exclusion (`Under 18`) | Rejected (`422`) |
| Dummy reCAPTCHA token in production | Rejected (`403`) |
| Unauthenticated `/api/admin/metrics` & `/api/admin/export` | Rejected (`401`) |
| Admin login + HMAC token + metrics + CSV export | `200 OK` (19 valid submissions, SPSS/R CSV verified) |
| Security HTTP response headers | Verified `nosniff`, `DENY`, `strict-origin-when-cross-origin`, `Permissions-Policy`, `HSTS` |

---

## 4. Pre-Launch Deployment Checklist

1. **Rotate Secrets:** Change the MongoDB Atlas password for user `Admin`, set a strong unique `ADMIN_PASSWORD`, and generate a random 64-character `HASH_SALT` in your hosting provider's environment variables.
2. **Google reCAPTCHA v3 Domains:** Verify your live deployment domain (e.g., `your-app.vercel.app` or custom domain) is added in the Google reCAPTCHA Admin Console for key `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`.
3. **MongoDB Backups:** Ensure MongoDB Atlas automated snapshots/backups are enabled before sharing the survey link publicly.
