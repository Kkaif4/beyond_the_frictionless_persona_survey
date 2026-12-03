import { NextRequest, NextResponse } from "next/server";
import { getCollections } from "@/lib/mongodb";
import { isValidAdminToken } from "@/lib/security";
import { calculateScores } from "@/lib/scoring";

export const dynamic = "force-dynamic";

function escapeCsvValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  let str = String(val);

  // Neutralize CSV/Spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(req: NextRequest) {
  const sessionCookie = req.cookies.get("admin_session")?.value;
  const authHeader = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  const providedToken = authHeader || sessionCookie;

  if (!isValidAdminToken(providedToken)) {
    return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 });
  }

  try {
    const { responses: responsesCol } = await getCollections();
    const responses = await responsesCol
      .find({})
      .sort({ submittedAt: -1, _id: -1 })
      .toArray();

    // Standardized Column Headers for SPSS / R (29 battery items + telemetry)
    const questionKeys = [
      "demo_age",
      "demo_gender",
      "demo_status",
      "demo_platform",
      "demo_purpose",
      "demo_freq",
      "demo_hours",
      "demo_rel",
      "aicds_1",
      "aicds_2",
      "aicds_3",
      "aicds_4",
      "aicds_5",
      "aicds_6",
      "aicds_7",
      "aicds_8",
      "mspss_1",
      "mspss_2",
      "attention_check",
      "mspss_3",
      "mspss_4",
      "dutch_1",
      "dutch_2",
      "dutch_3",
      "dutch_4",
      "dutch_5",
      "dutch_6",
      "dutch_7",
      "dutch_8",
    ];

    const headers = [
      "Response_ID",
      "Submitted_At_UTC",
      "reCAPTCHA_Score",
      "consent_agreed",
      "duration_seconds",
      "is_failed_check",
      ...questionKeys,
    ];
    const csvRows: string[] = [headers.join(",")];

    for (const record of responses) {
      const answers = record.answers || {};
      const scored = calculateScores(answers);

      const row = [
        escapeCsvValue(record.responseId || ""),
        escapeCsvValue(record.submittedAt ? new Date(record.submittedAt).toISOString() : ""),
        escapeCsvValue(record.recaptchaScore ?? 1.0),
        escapeCsvValue(record.consentAgreed ? 1 : 0),
        escapeCsvValue(
          typeof record.durationSeconds === "number" ? record.durationSeconds : ""
        ),
        escapeCsvValue(scored.isFailedCheck ? 1 : 0),
        ...questionKeys.map((key) => escapeCsvValue(answers[key] ?? "")),
      ];
      csvRows.push(row.join(","));
    }

    const csvContent = csvRows.join("\r\n");

    return new Response(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="iit_research_survey_export_${Date.now()}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("CSV Export failed:", error);
    return NextResponse.json(
      { success: false, error: "Failed to generate CSV export." },
      { status: 500 }
    );
  }
}
