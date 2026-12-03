import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { ensureIndexes, getCollections } from "@/lib/mongodb";
import {
  checkRateLimit,
  getClientIp,
  hashIntegrity,
  verifyRecaptchaToken,
} from "@/lib/security";
import {
  validateConsentAndDuration,
  validateFingerprint,
  validateSurveyPayload,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 16 * 1024; // 16 KB limit to prevent payload bloat

export async function POST(req: NextRequest) {
  try {
    // 1. Payload size guard
    const contentLength = Number(req.headers.get("content-length") || "0");
    if (contentLength > MAX_BODY_BYTES) {
      return NextResponse.json(
        {
          success: false,
          error: "Submission payload is too large. Please refresh the page and try again.",
        },
        { status: 413 }
      );
    }

    const rawText = await req.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return NextResponse.json(
        {
          success: false,
          error: "Submission payload exceeds maximum allowed size.",
        },
        { status: 413 }
      );
    }

    let body: any;
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid JSON payload. Please try submitting again.",
        },
        { status: 400 }
      );
    }

    const { answers, fingerprint, recaptchaToken, _hp } = body || {};

    // 2. Honeypot bot trap (silent fields must stay empty)
    if (typeof _hp === "string" && _hp.trim().length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Automated submission rejected.",
        },
        { status: 400 }
      );
    }

    // 3. Explicit Informed Consent & Duration Check
    const consentCheck = validateConsentAndDuration(body || {});
    if (!consentCheck.valid) {
      return NextResponse.json(
        {
          success: false,
          error: consentCheck.error || "Informed consent is required.",
        },
        { status: 400 }
      );
    }

    // 4. Validate fingerprint format
    const validFingerprint = validateFingerprint(fingerprint);
    if (!validFingerprint) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Device verification failed (missing or invalid browser signature). Please ensure JavaScript is enabled—your answers remain saved—and click Retry Submission.",
        },
        { status: 400 }
      );
    }

    // 5. Client IP extraction & Rate Limiting (anti-spam flood protection)
    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit("submit", clientIp, 3, 15 * 60 * 1000, true);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Too many submissions from this network in a short time. Please wait 15 minutes before trying again.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimit.retryAfterSeconds),
          },
        }
      );
    }

    // 6. Strict schema validation (29 items, optional gender, age 18-25, non-user exclusion)
    const validation = validateSurveyPayload(answers);
    if (!validation.valid || !validation.sanitizedAnswers) {
      return NextResponse.json(
        {
          success: false,
          error: validation.error || "Please complete all required survey questions.",
        },
        { status: validation.status || 400 }
      );
    }

    // 7. Google reCAPTCHA v3 Verification
    const recaptchaResult = await verifyRecaptchaToken(
      recaptchaToken,
      clientIp,
      "submit_survey"
    );
    if (!recaptchaResult.success) {
      return NextResponse.json(
        {
          success: false,
          error:
            recaptchaResult.error ||
            "Security verification failed. Your answers remain saved—please click Retry Submission.",
        },
        { status: 403 }
      );
    }

    // 8. Ensure indexes and check Anti-Duplication Integrity (SHA-256 Hashed IP + Fingerprint)
    await ensureIndexes();
    const integrityHash = hashIntegrity(clientIp, validFingerprint);
    const { integrity: integrityCol, responses: responsesCol } = await getCollections();

    const existingSubmission = await integrityCol.findOne({ hash: integrityHash });
    if (existingSubmission) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Duplicate Submission: A response has already been recorded from this device and network. To preserve research integrity, each participant may submit only once.",
        },
        { status: 429 }
      );
    }

    // 9. Atomic record creation with rollback guard to prevent data loss
    const now = new Date();
    await integrityCol.insertOne(
      {
        hash: integrityHash,
        createdAt: now,
      },
      { writeConcern: { w: "majority" } }
    );

    const responseId = `RES-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    try {
      await responsesCol.insertOne(
        {
          responseId,
          answers: validation.sanitizedAnswers,
          consentAgreed: true,
          consentTimestamp: now,
          durationSeconds: consentCheck.durationSeconds,
          submittedAt: now,
          anonymizedHashSnippet: integrityHash.substring(0, 8),
          recaptchaScore: recaptchaResult.score ?? 1.0,
        },
        { writeConcern: { w: "majority" } }
      );
    } catch (insertError) {
      // Roll back integrity lock so user can retry and zero data is lost
      await integrityCol.deleteOne({ hash: integrityHash }).catch((rollbackErr) => {
        console.error("Failed to rollback integrity hash after response insert error:", rollbackErr);
      });
      throw insertError;
    }

    // Return strictly neutral confirmation (no diagnostic scores exposed to participant)
    return NextResponse.json({
      success: true,
      responseId,
      message: "Thank you for completing the study. Your anonymous response has been recorded.",
    });
  } catch (error: any) {
    if (error?.code === 11000) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Duplicate Submission: A response from this device and network has already been received.",
        },
        { status: 429 }
      );
    }

    console.error("Survey submission server error:", error);

    const errName = error?.name || "UnknownError";
    const errMsg = String(error?.message || "");
    let errorCode = `ERR_SERVER:${errName}`;
    let userMessage =
      "A temporary server error prevented saving your response. Your answers are still intact—please click Submit again in a few seconds.";

    if (errMsg.includes("DATABASE_URI")) {
      errorCode = "ERR_DB_CONFIG";
      userMessage =
        "Server database configuration error (ERR_DB_CONFIG). Please ensure DATABASE_URI is configured on the server.";
    } else if (
      errName === "MongoServerSelectionError" ||
      errName === "MongoNetworkTimeoutError" ||
      errName === "MongoNetworkError"
    ) {
      errorCode = "ERR_DB_CONNECT";
      userMessage =
        "Database connection timed out (ERR_DB_CONNECT). Your answers are still intact—please click Submit again in a few seconds.";
    }

    return NextResponse.json(
      {
        success: false,
        errorCode,
        error: userMessage,
      },
      { status: 500 }
    );
  }
}
