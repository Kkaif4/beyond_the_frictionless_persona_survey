import crypto from "crypto";
import { NextRequest } from "next/server";
import { ensureIndexes, getCollections } from "@/lib/mongodb";

const DEFAULT_DEV_SALT = "dev_only_salt_change_in_production";
const DEFAULT_DEV_PASS = "academic_secure_password_2026";

function getHashSalt(): string {
  const salt = process.env.HASH_SALT;
  if (!salt && process.env.NODE_ENV === "production") {
    console.warn("[SECURITY WARNING] HASH_SALT env variable is not set in production.");
  }
  return salt || DEFAULT_DEV_SALT;
}

function getAdminPassword(): string {
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass && process.env.NODE_ENV === "production") {
    console.warn("[SECURITY WARNING] ADMIN_PASSWORD env variable is not set in production.");
  }
  return (pass || DEFAULT_DEV_PASS).trim();
}

function getRecaptchaSecret(): string {
  return process.env.RECAPTCHA_SECRET_KEY || "";
}

function getSessionSigningKey(): Buffer {
  return crypto
    .createHash("sha256")
    .update(`${getAdminPassword()}:${getHashSalt()}:session_signing_key`)
    .digest();
}

/**
 * Extract normalized client IP address from request headers.
 */
export function getClientIp(req: NextRequest): string {
  const cfIp = req.headers.get("cf-connecting-ip");
  const realIp = req.headers.get("x-real-ip");
  const forwarded = req.headers.get("x-forwarded-for");
  const raw = cfIp || (forwarded ? forwarded.split(",")[0] : realIp) || "127.0.0.1";
  return raw.trim().slice(0, 64);
}

/**
 * Mathematically scramble client IP + browser fingerprint using SHA-256 with server salt.
 * Ensures strict zero-knowledge privacy: impossible to reverse-engineer to the original IP or device.
 */
export function hashIntegrity(ip: string, fingerprint: string): string {
  const normalizedIp = (ip || "unknown_ip").trim();
  const normalizedFp = (fingerprint || "unknown_fp").trim();
  return crypto
    .createHash("sha256")
    .update(`${normalizedIp}:${normalizedFp}:${getHashSalt()}`)
    .digest("hex");
}

/**
 * Hash rate-limit key so raw IP addresses are never stored in MongoDB.
 */
export function hashRateLimitKey(scope: string, ip: string): string {
  return crypto
    .createHash("sha256")
    .update(`rl:${scope}:${ip.trim()}:${getHashSalt()}`)
    .digest("hex");
}

/**
 * MongoDB-backed sliding-window rate limiter (works across serverless instances).
 */
export async function checkRateLimit(
  scope: string,
  ip: string,
  maxRequests: number,
  windowMs: number,
  recordAttempt: boolean = true
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  try {
    await ensureIndexes();
    const { rateLimits } = await getCollections();
    const key = hashRateLimitKey(scope, ip);
    const now = new Date();

    const activeCount = await rateLimits.countDocuments({
      key,
      expiresAt: { $gt: now },
    });

    if (activeCount >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(windowMs / 1000),
      };
    }

    if (recordAttempt) {
      await rateLimits.insertOne({
        key,
        createdAt: now,
        expiresAt: new Date(now.getTime() + windowMs),
      });
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - activeCount - (recordAttempt ? 1 : 0)),
      retryAfterSeconds: 0,
    };
  } catch (err) {
    console.error("Rate limit check error (failing open to preserve availability):", err);
    return { allowed: true, remaining: 1, retryAfterSeconds: 0 };
  }
}

/**
 * Constant-time admin password verification using SHA-256 digests.
 */
export function verifyAdminPassword(candidate: string): boolean {
  if (!candidate || typeof candidate !== "string") return false;
  const expectedDigest = crypto
    .createHash("sha256")
    .update(getAdminPassword())
    .digest();
  const candidateDigest = crypto
    .createHash("sha256")
    .update(candidate.trim())
    .digest();
  return crypto.timingSafeEqual(expectedDigest, candidateDigest);
}

/**
 * Generate an HMAC-SHA256 signed admin session token valid for 24 hours.
 */
export function generateAdminToken(): string {
  const payload = {
    role: "admin",
    iat: Date.now(),
    exp: Date.now() + 24 * 60 * 60 * 1000, // 24 hours
    nonce: crypto.randomBytes(8).toString("hex"),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", getSessionSigningKey())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

/**
 * Verify an HMAC-SHA256 signed admin session token in constant time.
 */
export function isValidAdminToken(token: string | null | undefined): boolean {
  if (!token || typeof token !== "string") return false;
  const parts = token.trim().split(".");
  if (parts.length !== 2) return false;

  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSigningKey())
    .update(encodedPayload)
    .digest("base64url");

  const expectedBuf = Buffer.from(expectedSig);
  const providedBuf = Buffer.from(providedSig);
  if (expectedBuf.length !== providedBuf.length) return false;
  if (!crypto.timingSafeEqual(expectedBuf, providedBuf)) return false;

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf-8"));
    if (payload.role !== "admin") return false;
    if (typeof payload.exp !== "number" || Date.now() > payload.exp) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Verify Google reCAPTCHA v3 token strictly in production.
 */
export async function verifyRecaptchaToken(
  token: string,
  remoteip?: string,
  expectedAction: string = "submit_survey"
): Promise<{ success: boolean; score?: number; error?: string }> {
  if (!token || typeof token !== "string") {
    return {
      success: false,
      error:
        "Security verification token is missing. Your answers remain saved—if you use an ad blocker or strict script blocker, pause it for this page and click Retry Submission.",
    };
  }

  const secretKey = getRecaptchaSecret();
  const isDev = process.env.NODE_ENV === "development";

  // Development-only bypass (strictly disabled in production)
  if (isDev && (process.env.RECAPTCHA_DEV_BYPASS === "true" || secretKey.includes("PLACEHOLDER"))) {
    return { success: true, score: 0.9 };
  }

  if (!secretKey || secretKey.includes("PLACEHOLDER")) {
    return {
      success: false,
      error: "Server reCAPTCHA configuration is missing. Please contact the study administrator.",
    };
  }

  try {
    const formData = new URLSearchParams();
    formData.append("secret", secretKey);
    formData.append("response", token);
    if (remoteip) {
      formData.append("remoteip", remoteip);
    }

    const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      body: formData,
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      return {
        success: false,
        error: "Security verification service returned an error. Please try again in a moment.",
      };
    }

    const data = await res.json();

    if (!data.success) {
      const codes = Array.isArray(data["error-codes"]) ? data["error-codes"].join(", ") : "invalid-input";
      console.warn("reCAPTCHA rejected token:", codes);
      return {
        success: false,
        error:
          "Automated security check could not verify your browser session (often caused by strict ad blockers, tracking protection, or an unsupported test host). Your answers are safely saved—please allow verification for this site and click Retry Submission.",
      };
    }

    // Verify expected action matches when provided by reCAPTCHA v3
    if (data.action && data.action !== expectedAction) {
      console.warn(`reCAPTCHA action mismatch: expected ${expectedAction}, got ${data.action}`);
      return {
        success: false,
        error: "Security token verification mismatched. Your answers remain saved—please click Retry Submission.",
      };
    }

    // Google reCAPTCHA v3 returns a score between 0.0 (bot) and 1.0 (human)
    const minScore = Number(process.env.RECAPTCHA_MIN_SCORE || "0.5");
    const score = typeof data.score === "number" ? data.score : 0;
    if (score < minScore) {
      return {
        success: false,
        score,
        error:
          "Automated bot-like activity was detected. If you are a human participant, please disable VPNs or strict privacy blockers and try again.",
      };
    }

    return { success: true, score };
  } catch (err) {
    console.error("Google reCAPTCHA verification error:", err);
    return {
      success: false,
      error: "Could not reach the security verification server. Please check your connection and try again.",
    };
  }
}
