/** Who may open the app. It has no login of its own, so this is the only gate. */

const LOCAL = new Set(["localhost", "127.0.0.1"]);

export type Phone = { host?: string; user?: string };
export type Caller = { host: string | null; forwardedHost: string | null; tailscaleUser: string | null };

const bare = (host: string) => host.replace(/:\d+$/, "").toLowerCase();

/**
 * This machine, or the owner's own devices through Tailscale Serve.
 *
 * Serve connects from this machine too, so a request counts as local only without Tailscale's
 * user header. Serve sets that header itself and drops any copy a client sends, and the server
 * listens on 127.0.0.1 alone, so nobody can reach it with a forged one. Checking the host as well
 * stops web pages that point their own domain at 127.0.0.1.
 */
export function isAllowed(caller: Caller, phone: Phone): boolean {
  const hosts = [caller.host, caller.forwardedHost].filter((h): h is string => !!h).map(bare);
  if (!hosts.length) return false;
  if (hosts.every((h) => LOCAL.has(h)) && caller.tailscaleUser === null) return true;
  if (!phone.host || !phone.user) return false;
  const known = hosts.every((h) => LOCAL.has(h) || h === phone.host!.toLowerCase());
  return known && caller.tailscaleUser?.toLowerCase() === phone.user.toLowerCase();
}
