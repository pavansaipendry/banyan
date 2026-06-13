import { NextResponse } from "next/server";
import { usageSummary } from "@/lib/usage";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(usageSummary());
}
