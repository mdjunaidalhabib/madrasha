import geoip from "fast-geoip";
import { BlockList, isIPv4, isIPv6 } from "net";

export interface IpLocation {
  city: string | null;
  country: string | null;
}

/** Normalises Express's req.ip ("::ffff:1.2.3.4" -> "1.2.3.4"). */
export const normalizeIp = (ip?: string | null): string | null => {
  if (!ip) return null;
  return ip.startsWith("::ffff:") ? ip.slice(7) : ip;
};

/** Cloudflare's published edge ranges (cloudflare.com/ips). Behind the CF
 * proxy req.ip is one of these - a CF data-centre (Zagreb, San Jose, ...),
 * not the visitor. */
const CLOUDFLARE_EDGES = new BlockList();
for (const cidr of [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22",
  "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20",
  "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
  "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
]) {
  const [net, bits] = cidr.split("/");
  CLOUDFLARE_EDGES.addSubnet(net, Number(bits), "ipv4");
}
for (const cidr of [
  "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32",
  "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
]) {
  const [net, bits] = cidr.split("/");
  CLOUDFLARE_EDGES.addSubnet(net, Number(bits), "ipv6");
}

const isCloudflareEdge = (ip: string): boolean => {
  if (isIPv4(ip)) return CLOUDFLARE_EDGES.check(ip, "ipv4");
  if (isIPv6(ip)) return CLOUDFLARE_EDGES.check(ip, "ipv6");
  return false;
};

/** The visitor's real IP. When the request reached us through Cloudflare
 * (req.ip is a CF edge), CF-Connecting-IP carries the actual client - only
 * trusted in that case, so a direct caller can't spoof it. */
export const clientIp = (req: { ip?: string; get(name: string): string | undefined }): string | null => {
  const ip = normalizeIp(req.ip);
  if (ip && isCloudflareEdge(ip)) {
    const real = normalizeIp(req.get("cf-connecting-ip")?.trim());
    if (real && (isIPv4(real) || isIPv6(real))) return real;
  }
  return ip;
};

/** Approximate city/country for an IP from the offline GeoLite data bundled
 * with fast-geoip - no third-party request. Private/local IPs and lookup
 * failures resolve to nulls; this is display-only, never security-relevant. */
export async function lookupIpLocation(ip?: string | null): Promise<IpLocation> {
  if (!ip) return { city: null, country: null };
  try {
    const hit = await geoip.lookup(ip);
    return { city: hit?.city || null, country: hit?.country || null };
  } catch {
    return { city: null, country: null };
  }
}
