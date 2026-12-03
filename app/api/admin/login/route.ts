import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  generateAdminToken,
  getClientIp,
  verifyAdminPassword,
} from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const clientIp = getClientIp(req);

    // Brute-force protection: check failed attempt count (max 5 per 15 mins)
    const rateCheck = await checkRateLimit("admin_login", clientIp, 5, 15 * 60 * 1000, false);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: "Too many failed login attempts. Please wait 15 minutes before trying again.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateCheck.retryAfterSeconds),
          },
        }
      );
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const password = typeof body?.password === "string" ? body.password : "";

    if (!verifyAdminPassword(password)) {
      // Record failed attempt against IP rate limit
      await checkRateLimit("admin_login", clientIp, 5, 15 * 60 * 1000, true);
      return NextResponse.json(
        { success: false, error: "Invalid administrative credentials." },
        { status: 401 }
      );
    }

    const sessionToken = generateAdminToken();
    const isHttps =
      req.nextUrl.protocol === "https:" ||
      req.headers.get("x-forwarded-proto") === "https";

    const response = NextResponse.json({
      success: true,
      token: sessionToken,
      message: "Admin authentication successful.",
    });

    response.cookies.set("admin_session", sessionToken, {
      httpOnly: true,
      secure: isHttps,
      sameSite: "lax",
      maxAge: 60 * 60 * 24, // 24 hours
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Admin login error:", error);
    return NextResponse.json(
      { success: false, error: "Authentication processing error." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true, message: "Logged out." });
  response.cookies.delete("admin_session");
  return response;
}
