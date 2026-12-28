export const GOOGLE_OAUTH_COOKIE = "cdw_google_oauth";

export function getAppOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const url = new URL(req.url);
  return url.origin;
}
