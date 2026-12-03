import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";

export const dynamic = "force-dynamic";

export async function GET() {
  const start = Date.now();
  const hasDbUri = Boolean(
    process.env.DATABASE_URI &&
      !process.env.DATABASE_URI.includes("<username>") &&
      !process.env.DATABASE_URI.includes("cluster.mongodb.net")
  );
  const hasRecaptchaKeys = Boolean(
    process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY &&
      process.env.RECAPTCHA_SECRET_KEY &&
      !process.env.RECAPTCHA_SECRET_KEY.includes("PLACEHOLDER")
  );

  if (!hasDbUri) {
    return NextResponse.json(
      {
        ok: false,
        dbConfigured: false,
        dbConnected: false,
        recaptchaConfigured: hasRecaptchaKeys,
        errorCode: "ERR_DB_CONFIG",
        message: "DATABASE_URI is missing or still uses placeholder value.",
      },
      { status: 500 }
    );
  }

  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    return NextResponse.json({
      ok: true,
      dbConfigured: true,
      dbConnected: true,
      recaptchaConfigured: hasRecaptchaKeys,
      latencyMs: Date.now() - start,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        ok: false,
        dbConfigured: true,
        dbConnected: false,
        recaptchaConfigured: hasRecaptchaKeys,
        latencyMs: Date.now() - start,
        errorCode: error?.name || "ERR_DB_CONNECT",
        message: "Database ping failed.",
      },
      { status: 500 }
    );
  }
}
