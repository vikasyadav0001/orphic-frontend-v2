import { NextResponse, NextRequest } from "next/server";
import { scalekit } from "@/auth/scalekit-client";

export const dynamic = 'force-dynamic';

function getPublicOrigin(req: NextRequest): string {
  const forwardedHost = req.headers.get("x-forwarded-host");
  const host = forwardedHost || req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") || "https";

  if (host && !host.includes("localhost") && !host.includes("127.0.0.1")) {
    return `${proto}://${host}`;
  }

  return new URL(req.url).origin;
}

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);
  const postLogoutRedirectUri = `${origin}/`;

  const idTokenHint = req.cookies.get("scalekit_token")?.value || req.cookies.get("orphic_auth")?.value;

  let redirectTargetUrl = postLogoutRedirectUri;

  try {
    const logoutUrl = scalekit.getLogoutUrl({
      idTokenHint: idTokenHint || undefined,
      postLogoutRedirectUri: postLogoutRedirectUri,
    });
    if (logoutUrl) {
      redirectTargetUrl = logoutUrl;
    }
  } catch (err) {
    console.error("Error generating Scalekit logout URL:", err);
  }

  const response = NextResponse.redirect(redirectTargetUrl);

  const cookiesToClear = ["scalekit_token", "orphic_auth", "orphic_token", "auth_token", "access_token"];
  const isProd = process.env.NODE_ENV === "production";

  for (const cookieName of cookiesToClear) {
    response.cookies.delete(cookieName);
    response.cookies.set(cookieName, "", {
      path: "/",
      expires: new Date(0),
      maxAge: 0,
      httpOnly: false,
      secure: isProd,
    });
  }

  return response;
}

export async function POST(req: NextRequest) {
  return GET(req);
}

