import { NextRequest, NextResponse } from "next/server";
import { getCollections } from "@/lib/mongodb";
import { isValidAdminToken } from "@/lib/security";
import { scoreSubmission } from "@/lib/scoring";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sessionCookie = req.cookies.get("admin_session")?.value;
  const authHeader = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  const providedToken = authHeader || sessionCookie;

  if (!isValidAdminToken(providedToken)) {
    return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 });
  }

  try {
    const { responses: responsesCol, inquiries: inquiriesCol } = await getCollections();
    const [rawDocs, rawInquiries] = await Promise.all([
      responsesCol.find({}).sort({ submittedAt: -1, _id: -1 }).toArray(),
      inquiriesCol.find({}).sort({ createdAt: -1, _id: -1 }).toArray(),
    ]);

    const inquiries = rawInquiries.map((doc) => ({
      id: doc._id.toString(),
      message: String(doc.message || ""),
      replyTo: doc.replyTo ? String(doc.replyTo) : null,
      createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    }));

    const scoredSubmissions = rawDocs.map(scoreSubmission);
    const validSubmissions = scoredSubmissions.filter((s) => !s.isFailedCheck);

    const totalValid = validSubmissions.length;
    const highTargetMatchCount = validSubmissions.filter(
      (s) => s.profileBadge === "HIGH_TARGET_MATCH"
    ).length;
    const moderateMatchCount = validSubmissions.filter(
      (s) => s.profileBadge === "MODERATE_MATCH"
    ).length;
    const baselineMatchCount = validSubmissions.filter(
      (s) => s.profileBadge === "BASELINE_LOW_MATCH"
    ).length;

    const highTargetPercent =
      totalValid > 0 ? Number(((highTargetMatchCount / totalValid) * 100).toFixed(1)) : 0;
    const moderatePercent =
      totalValid > 0 ? Number(((moderateMatchCount / totalValid) * 100).toFixed(1)) : 0;
    const baselinePercent =
      totalValid > 0 ? Number(((baselineMatchCount / totalValid) * 100).toFixed(1)) : 0;

    const totalAicds = validSubmissions.reduce((acc, s) => acc + s.scores.aicds, 0);
    const avgAicds = totalValid > 0 ? Number((totalAicds / totalValid).toFixed(1)) : 0;

    const totalValidation = validSubmissions.reduce((acc, s) => acc + s.scores.validation, 0);
    const avgValidation =
      totalValid > 0 ? Number((totalValidation / totalValid).toFixed(1)) : 0;

    const totalAvoidance = validSubmissions.reduce((acc, s) => acc + s.scores.avoidance, 0);
    const avgAvoidance = totalValid > 0 ? Number((totalAvoidance / totalValid).toFixed(1)) : 0;

    const totalCollab = validSubmissions.reduce((acc, s) => acc + s.scores.collab, 0);
    const avgCollab = totalValid > 0 ? Number((totalCollab / totalValid).toFixed(1)) : 0;

    return NextResponse.json({
      success: true,
      summary: {
        totalSubmissions: scoredSubmissions.length,
        totalValidSubmissions: totalValid,
        failedCheckCount: scoredSubmissions.length - totalValid,
        highTargetMatchCount,
        highTargetMatchPercent: highTargetPercent,
        moderateMatchCount,
        moderateMatchPercent: moderatePercent,
        baselineMatchCount,
        baselineMatchPercent: baselinePercent,
        averageAicds: avgAicds,
        averageValidation: avgValidation,
        averageAvoidance: avgAvoidance,
        averageCollab: avgCollab,
      },
      submissions: scoredSubmissions,
      inquiries,
    });
  } catch (error: any) {
    console.error("Admin metrics load error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Unable to retrieve survey metrics from the database.",
      },
      { status: 500 }
    );
  }
}
