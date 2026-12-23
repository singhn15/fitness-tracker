import { NextResponse, type NextRequest } from "next/server";
import { isAllowed } from "@/lib/access";

export function proxy({ headers }: NextRequest) {
  const caller = {
    host: headers.get("host"),
    forwardedHost: headers.get("x-forwarded-host"),
    tailscaleUser: headers.get("tailscale-user-login"),
  };
  // Both are set by scripts/phone.sh; without them only this machine gets in.
  const phone = { host: process.env.FITNESS_PHONE_HOST, user: process.env.FITNESS_PHONE_USER };
  return isAllowed(caller, phone) ? NextResponse.next() : new NextResponse("Forbidden", { status: 403 });
}
