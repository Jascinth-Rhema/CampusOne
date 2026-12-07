import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    const proto = request.headers.get("x-forwarded-proto");
    const host = request.headers.get("host") || "";
    const isLocalHost =
      host.startsWith("localhost") || host.startsWith("127.0.0.1");
    if (proto === "http" && !isLocalHost) {
      const httpsUrl = new URL(request.url);
      httpsUrl.protocol = "https:";
      return NextResponse.redirect(httpsUrl, 308);
    }
  }
  return NextResponse.next();
}
