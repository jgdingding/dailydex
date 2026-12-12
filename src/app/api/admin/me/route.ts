import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/admin/auth";

export async function GET(request: Request) {
  const check = await verifyAdminRequest(request);
  if (!check.ok) {
    return NextResponse.json({ isAdmin: false }, { status: 200 });
  }
  return NextResponse.json({
    isAdmin: true,
    admin: {
      username: check.admin.username,
      email: check.admin.email,
    },
  });
}
