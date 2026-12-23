import { NextResponse, type NextRequest } from "next/server";

// The app has no login and shows health data, so it only answers to this machine's own name.
// The scripts bind to 127.0.0.1; this check also stops DNS-rebinding pages from reading it.
// Replace this with real authentication before hosting the app anywhere.
const LOCAL = new Set(["localhost", "127.0.0.1"]);

export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  return LOCAL.has(host) ? NextResponse.next() : new NextResponse("Forbidden", { status: 403 });
}
