import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCollections } from "@/lib/mongodb";
import { isValidAdminToken } from "@/lib/security";

export const dynamic = "force-dynamic";

/**
 * Deletes a resolved participant inquiry from `inquiries_collection` (admin-authenticated).
 */
export async function DELETE(req: NextRequest) {
  const sessionCookie = req.cookies.get("admin_session")?.value;
  const authHeader = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const providedToken = authHeader || sessionCookie;

  if (!isValidAdminToken(providedToken)) {
    return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get("id")?.trim() || "";
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ success: false, error: "Invalid inquiry ID." }, { status: 400 });
  }

  try {
    const { inquiries } = await getCollections();
    const result = await inquiries.deleteOne({ _id: new ObjectId(id) });
    if (result.deletedCount === 0) {
      return NextResponse.json({ success: false, error: "Inquiry not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Failed to delete inquiry:", err);
    return NextResponse.json(
      { success: false, error: "Unable to delete inquiry." },
      { status: 500 }
    );
  }
}
