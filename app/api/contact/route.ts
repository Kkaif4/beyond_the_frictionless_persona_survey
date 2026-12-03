import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { checkRateLimit, getClientIp } from "@/lib/security";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Accepts anonymous or reply-optional inquiries for the study coordinator.
 */
export async function POST(req: NextRequest) {
  try {
    const rawText = await req.text();
    if (rawText.length > 8192) {
      return NextResponse.json(
        { success: false, error: "Inquiry payload is too large." },
        { status: 413 }
      );
    }

    let body: { message?: unknown; replyTo?: unknown; _hp?: unknown };
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid request payload." },
        { status: 400 }
      );
    }

    if (typeof body?._hp === "string" && body._hp.trim().length > 0) {
      return NextResponse.json(
        { success: false, error: "Automated submission rejected." },
        { status: 400 }
      );
    }

    const message = typeof body?.message === "string" ? body.message.trim() : "";
    const replyTo = typeof body?.replyTo === "string" ? body.replyTo.trim() : "";

    if (message.length < 10 || message.length > 1500) {
      return NextResponse.json(
        {
          success: false,
          error: "Please write a message between 10 and 1,500 characters.",
        },
        { status: 400 }
      );
    }

    if (replyTo && (replyTo.length > 120 || !EMAIL_RE.test(replyTo))) {
      return NextResponse.json(
        {
          success: false,
          error: "Please enter a valid optional email address or leave it blank.",
        },
        { status: 400 }
      );
    }

    const clientIp = getClientIp(req);
    const rateLimit = await checkRateLimit("contact", clientIp, 5, 60 * 60 * 1000, true);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: "Too many messages sent recently. Please try again later.",
        },
        { status: 429 }
      );
    }

    const db = await getDb();
    await db.collection("inquiries_collection").insertOne({
      message,
      replyTo: replyTo || null,
      createdAt: new Date(),
    });

    return NextResponse.json({
      success: true,
      message: "Your inquiry has been sent to the study coordinator.",
    });
  } catch (err) {
    console.error("Failed to save study inquiry:", err);
    return NextResponse.json(
      {
        success: false,
        error: "Could not send inquiry right now. Please try again in a moment.",
      },
      { status: 500 }
    );
  }
}
