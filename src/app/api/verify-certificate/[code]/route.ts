import { NextResponse } from "next/server";
import { db, certificates } from "@/db";
import { eq } from "drizzle-orm";

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const rows = await db
    .select()
    .from(certificates)
    .where(eq(certificates.certificateCode, code.trim().toUpperCase()))
    .limit(1);

  if (!rows[0]) {
    return NextResponse.json(
      { valid: false, error: "Certificate ID not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({ valid: true, certificate: rows[0] });
}
