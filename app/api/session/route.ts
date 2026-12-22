import { NextResponse } from "next/server";
import { COOKIE, readSession } from "@/lib/session";

export async function GET() {
  const existing = await readSession();
  const sessionId = existing ?? crypto.randomUUID();
  const response = NextResponse.json({ sessionId });
  if (!existing) response.cookies.set(COOKIE, sessionId, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", maxAge: 24 * 60 * 60, path: "/" });
  return response;
}
