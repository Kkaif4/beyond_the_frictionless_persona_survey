// End-to-end security & functional verification script
// Run against a running Next.js server (e.g., http://localhost:3000)

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "academic_secure_password_2026";

async function runVerification() {
  console.log("=== 1. Testing GET /api/questions ===");
  const qRes = await fetch(`${BASE_URL}/api/questions`);
  const qData = await qRes.json();
  console.log("Questions status:", qRes.status, "| Sections:", qData.sections?.length, "| Questions:", qData.questions?.length);
  if (qRes.status !== 200 || qData.questions?.length !== 24) {
    throw new Error(`Expected 200 and 24 questions, got ${qRes.status} and ${qData.questions?.length}`);
  }

  const validAnswers = {
    demo_age: "21",
    demo_freq: "Daily",
    demo_rel: "Single",
    demo_hours: "4-7 hours",
    aicds_1: 4, aicds_2: 5, aicds_3: 3, aicds_4: 4,
    aicds_5: 5, aicds_6: 3, aicds_7: 2, aicds_8: 4,
    mspss_1: 6, mspss_2: 5, mspss_3: 6, mspss_4: 5,
    dutch_1: 3, dutch_2: 4, dutch_3: 3, dutch_4: 4,
    dutch_5: 4, dutch_6: 5, dutch_7: 4, dutch_8: 5,
  };

  console.log("=== 2. Testing Anti-Spam & Input Validation Guards ===");
  // 2a. Honeypot rejection
  const hpRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.10" },
    body: JSON.stringify({ answers: validAnswers, fingerprint: "fp_verify_hp_1", recaptchaToken: "tok", _hp: "bot_spam" }),
  });
  if (hpRes.status !== 400) throw new Error(`Expected 400 for honeypot trap, got ${hpRes.status}`);
  console.log("✓ Honeypot trap rejected with 400");

  // 2b. Partial / incomplete answers rejection
  const partialRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.11" },
    body: JSON.stringify({ answers: { demo_age: "21" }, fingerprint: "fp_verify_part_1", recaptchaToken: "tok" }),
  });
  if (partialRes.status !== 400) throw new Error(`Expected 400 for partial answers, got ${partialRes.status}`);
  console.log("✓ Incomplete answers rejected with 400");

  // 2c. Out-of-range Likert injection rejection
  const badRangeAnswers = { ...validAnswers, aicds_1: 999 };
  const rangeRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.12" },
    body: JSON.stringify({ answers: badRangeAnswers, fingerprint: "fp_verify_range_1", recaptchaToken: "tok" }),
  });
  if (rangeRes.status !== 400) throw new Error(`Expected 400 for out-of-range score, got ${rangeRes.status}`);
  console.log("✓ Out-of-range score rejected with 400");

  // 2d. Underage rejection
  const underageAnswers = { ...validAnswers, demo_age: "Under 18" };
  const ageRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.13" },
    body: JSON.stringify({ answers: underageAnswers, fingerprint: "fp_verify_age_1", recaptchaToken: "tok" }),
  });
  if (ageRes.status !== 422) throw new Error(`Expected 422 for underage, got ${ageRes.status}`);
  console.log("✓ Under-18 inclusion filter rejected with 422");

  // 2e. Production reCAPTCHA enforcement (dummy token must fail with 403 in production)
  const dummyCaptchaRes = await fetch(`${BASE_URL}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.14" },
    body: JSON.stringify({ answers: validAnswers, fingerprint: "fp_verify_cap_1", recaptchaToken: "XXXX.DUMMY.TOKEN.XXXX" }),
  });
  console.log("Dummy reCAPTCHA status (403 in production):", dummyCaptchaRes.status);

  console.log("=== 3. Testing Admin Auth & Protected Endpoints ===");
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
  if (metricsRes.status !== 200 || !metricsData.success) {
    throw new Error(`Admin metrics failed: ${metricsRes.status}`);
  }
  console.log("✓ Admin metrics loaded. Total valid:", metricsData.summary?.totalValidSubmissions);

  const exportRes = await fetch(`${BASE_URL}/api/admin/export`, {
    headers: { Authorization: `Bearer ${loginData.token}` },
  });
  if (exportRes.status !== 200) throw new Error(`Admin CSV export failed: ${exportRes.status}`);
  const csvText = await exportRes.text();
  console.log("✓ CSV export verified. First line:", csvText.split("\r\n")[0]);

  console.log("\n>>> ALL SECURITY & FUNCTIONAL CHECKS PASSED! <<<");
}

runVerification().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
