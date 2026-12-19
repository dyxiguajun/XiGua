export function cockpitBaseUrl(user) {
  return user?.role === "admin" ? "https://api.dyxiguajun.dpdns.org/v1" : "";
}

// Never pair a key with an address from the page, the clipboard or the private fallback.
export function cockpitConnectionText(user, token, includeAddress) {
  const address = cockpitBaseUrl(user);
  if (!address || !token) return "";
  return includeAddress ? `Base URL: ${address}\nAPI Key: ${token}` : token;
}

// Only the authenticated Home response supplies the optional private NAS identity.
const node = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const dashboard = new RegExp(`^https://(${node}\\.${node}\\.ts\\.net):9445/$`);

export function cockpitPrivateBaseUrl(user) {
  if (user?.role !== "admin" || typeof user.dashboardUrl !== "string") return "";
  const match = dashboard.exec(user.dashboardUrl);
  return match ? `https://${match[1]}:18971/v1` : "";
}
