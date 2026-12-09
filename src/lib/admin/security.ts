/** Exact origin pinning; never trust a forwarded Host supplied by a client. */
export function validAdminOrigin(request: Request, origin: string) {
  return (
    request.method === "POST" &&
    request.headers.get("origin") === origin &&
    request.headers.get("sec-fetch-site") !== "cross-site"
  );
}
