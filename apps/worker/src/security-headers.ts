/**
 * Baseline headers for the HTML shell, static assets and /api responses.
 * The same list is copied into apps/web/public/_headers. Static assets are
 * served by Cloudflare without entering this Worker, and API responses are
 * not covered by _headers. The browser test fails if those responses disagree.
 */
export const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self'",
  "style-src 'self'",
  // Motion's popLayout writes a <style> element while a HUD node leaves.
  "style-src-elem 'self' 'unsafe-inline'",
  // React sets style attributes (steering, gauges, paint chips).
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  // Same-origin fetch, WebSocket and the offline worker.
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
].join("; ");

export const securityHeaders: ReadonlyArray<readonly [string, string]> = [
  ["Content-Security-Policy", contentSecurityPolicy],
  ["Strict-Transport-Security", "max-age=15552000; includeSubDomains"],
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  [
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  ],
  ["X-Frame-Options", "DENY"],
];

export function applySecurityHeaders(headers: Headers): void {
  for (const [name, value] of securityHeaders) headers.set(name, value);
}
