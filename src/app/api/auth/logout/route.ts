import { NextResponse } from "next/server";
import { endSession } from "@/lib/server/auth";
import { route } from "@/lib/server/http";

export const POST = route(async (request) => endSession(request, NextResponse.json({ data: { ok: true } })));
