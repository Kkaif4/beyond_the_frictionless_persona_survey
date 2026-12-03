// End-to-end security, validation, consent & scoring verification script
// Run against a running Next.js server (e.g., http://localhost:3000)

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "academic_secure_password_2026";

async function runVerification() {
  console.log("=== 1. Testing GET /api/questions ===");
  const qRes = await fetch(`${BASE_URL}/api/questions`);
  const qData = await qRes.json();
  console.log("Questions status:", qRes.status, "| Sections:", qData.sections?.length, "| Questions:", qData.questions?.length);
  if (qRes.status !== 200 || qData.questions?.length !== 29) {
    throw new Error(`Expected 200 and 29 questions, got ${qRes.status} and ${qData.questions?.length}`);
  }

  const validAnswers = {
    demo_age: "21",
    demo_gender: "Female",
    demo_status: "Undergraduate",
    demo_platform: "ChatGPT",
    demo_purpose: "Academic/Work",
    demo_freq: "Daily",
    demo_hours: "4-7 hours",
    demo_rel: "Single",
    aicds_1: 4, aicds_2: 5, aicds_3: 3, aicds_4: 4,
    aicds_5: 5, aicds_6: 3, aicds_7: 2, aicds_8: 4,
    mspss_1: 6, mspss_2: 5, attention_check: 4, mspss_3: 6, mspss_4: 5,
    dutch_1: 3, dutch_2: 4, dutch_3: 3, dutch_4: 4,
    dutch_5: 4, dutch_6: 5, dutch_7: 4, dutch_8: 5,
  };

  console.log("=== 2. Testing Consent, Eligibility & Input Validation Guards ===");

  // 2a. Missing consentAgreed rejection
  const noConsentRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.9" },
    body: JSON.stringify({ answers: validAnswers, consentAgreed: false, durationSeconds: 180, fingerprint: "fp_verify_consent_1", recaptchaToken: "tok" }),
  });
  if (noConsentRes.status !== 400) throw new Error(`Expected 400 for missing consent, got ${noConsentRes.status}`);
  console.log("✓ Missing consent rejected with 400");

  // 2b. Honeypot rejection
  const hpRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.10" },
    body: JSON.stringify({ answers: validAnswers, consentAgreed: true, durationSeconds: 180, fingerprint: "fp_verify_hp_1", recaptchaToken: "tok", _hp: "bot_spam" }),
  });
  if (hpRes.status !== 400) throw new Error(`Expected 400 for honeypot trap, got ${hpRes.status}`);
  console.log("✓ Honeypot trap rejected with 400");

  // 2c. Partial / incomplete answers rejection
  const partialRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.11" },
    body: JSON.stringify({ answers: { demo_age: "21" }, consentAgreed: true, durationSeconds: 180, fingerprint: "fp_verify_part_1", recaptchaToken: "tok" }),
  });
  if (partialRes.status !== 400) throw new Error(`Expected 400 for partial answers, got ${partialRes.status}`);
  console.log("✓ Incomplete answers rejected with 400");

  // 2d. Out-of-range Likert injection rejection
  const rangeRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.12" },
    body: JSON.stringify({ answers: { ...validAnswers, aicds_1: 999 }, consentAgreed: true, durationSeconds: 180, fingerprint: "fp_verify_range_1", recaptchaToken: "tok" }),
  });
  if (rangeRes.status !== 400) throw new Error(`Expected 400 for out-of-range score, got ${rangeRes.status}`);
  console.log("✓ Out-of-range score rejected with 400");

  // 2e. Underage rejection (422)
  const ageRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.13" },
    body: JSON.stringify({ answers: { ...validAnswers, demo_age: "Under 18" }, consentAgreed: true, durationSeconds: 180, fingerprint: "fp_verify_age_1", recaptchaToken: "tok" }),
  });
  if (ageRes.status !== 422) throw new Error(`Expected 422 for underage, got ${ageRes.status}`);
  console.log("✓ Under-18 inclusion filter rejected with 422");

  // 2f. Non-user ("Never" & "0 hours (Never)") rejection (422)
  const neverFreqRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.15" },
    body: JSON.stringify({ answers: { ...validAnswers, demo_freq: "Never" }, consentAgreed: true, durationSeconds: 180, fingerprint: "fp_verify_never_1", recaptchaToken: "tok" }),
  });
  if (neverFreqRes.status !== 422) throw new Error(`Expected 422 for demo_freq=Never, got ${neverFreqRes.status}`);
  const zeroHoursRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.16" },
    body: JSON.stringify({ answers: { ...validAnswers, demo_hours: "0 hours (Never)" }, consentAgreed: true, durationSeconds: 180, fingerprint: "fp_verify_zero_1", recaptchaToken: "tok" }),
  });
  if (zeroHoursRes.status !== 422) throw new Error(`Expected 422 for demo_hours=0 hours (Never), got ${zeroHoursRes.status}`);
  console.log("✓ Non-user screening (Never / 0 hours) rejected with 422");

  // 2g. Optional demo_gender omitted passes validation & reaches reCAPTCHA (403 in prod without real token)
  const noGenderAnswers = { ...validAnswers };
  delete noGenderAnswers.demo_gender;
  const noGenderRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.17" },
    body: JSON.stringify({ answers: noGenderAnswers, consentAgreed: true, durationSeconds: 180, fingerprint: "fp_verify_nogender_1", recaptchaToken: "XXXX.DUMMY.TOKEN.XXXX" }),
  });
  if (noGenderRes.status === 400) {
    throw new Error(`Optional demo_gender omitted should NOT return 400! Got 400.`);
  }
  console.log("✓ Optional demo_gender omitted accepted by validator (status:", noGenderRes.status, ")");

  console.log("=== 3. Testing Admin Auth, averageValidation & 35-Column CSV Export ===");
  const unauthMetrics = await fetch(`${BASE_URL}/api/admin/metrics`);
  if (unauthMetrics.status !== 401) throw new Error(`Expected 401 for unauth metrics, got ${unauthMetrics.status}`);
  const unauthExport = await fetch(`${BASE_URL}/api/admin/export`);
  if (unauthExport.status !== 401) throw new Error(`Expected 401 for unauth export, got ${unauthExport.status}`);
  console.log("✓ Unauthenticated admin metrics & export rejected with 401");

  const loginRes = await fetch(`${BASE_URL}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: ADMIN_PASSWORD }),
  });
  const loginData = await loginRes.json();
  if (loginRes.status !== 200 || !loginData.token) {
    throw new Error(`Admin login failed: ${loginRes.status} ${JSON.stringify(loginData)}`);
  }
  console.log("✓ Admin login succeeded & issued signed HMAC token");

  const metricsRes = await fetch(`${BASE_URL}/api/admin/metrics`, {
    headers: { Authorization: `Bearer ${loginData.token}` },
  });
  const metricsData = await metricsRes.json();
  if (metricsRes.status !== 200 || !metricsData.success || metricsData.summary?.averageValidation === undefined) {
    throw new Error(`Admin metrics missing averageValidation or failed: ${metricsRes.status}`);
  }
  console.log("✓ Admin metrics loaded. Valid:", metricsData.summary.totalValidSubmissions, "| Avg AICDS:", metricsData.summary.averageAicds, "| Avg Validation:", metricsData.summary.averageValidation);

  const exportRes = await fetch(`${BASE_URL}/api/admin/export`, {
    headers: { Authorization: `Bearer ${loginData.token}` },
  });
  if (exportRes.status !== 200) throw new Error(`Admin CSV export failed: ${exportRes.status}`);
  const csvText = await exportRes.text();
  const headerCols = csvText.split("\r\n")[0].split(",");
  if (headerCols.length !== 35 || !headerCols.includes("consent_agreed") || !headerCols.includes("duration_seconds") || !headerCols.includes("attention_check") || !headerCols.includes("is_failed_check")) {
    throw new Error(`Unexpected CSV headers (${headerCols.length}): ${headerCols.join(",")}`);
  }
  console.log("✓ 35-column CSV export verified:", headerCols.join(","));

  console.log("\n>>> ALL UPDATED SECURITY, VALIDATION & SCORING CHECKS PASSED! <<<");
}

runVerification().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
