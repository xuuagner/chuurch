export type LinkPreview = {
  url: string;
  title: string | null;
  image: string | null;
  siteName: string | null;
  ok: boolean;
};

const FETCH_TIMEOUT_MS = 6000;
const MAX_HTML_BYTES = 512_000;
const MAX_REDIRECTS = 3;

export function hostnameFromUrl(raw: string): string | null {
  try {
    return new URL(raw).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function fallbackPreview(url: string): LinkPreview {
  return {
    url,
    title: null,
    image: null,
    siteName: hostnameFromUrl(url),
    ok: false,
  };
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function metaContent(html: string, keys: string[]): string | null {
  for (const key of keys) {
    const property = new RegExp(
      `<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']+)["'][^>]*>`,
      "i",
    );
    const contentFirst = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${key}["'][^>]*>`,
      "i",
    );
    const match = html.match(property) ?? html.match(contentFirst);
    if (match?.[1]) return decodeHtml(match[1]);
  }
  return null;
}

function absolutize(base: string, maybeRelative: string | null): string | null {
  if (!maybeRelative) return null;
  try {
    return new URL(maybeRelative, base).toString();
  } catch {
    return null;
  }
}

export function parseOpenGraph(html: string, pageUrl: string): LinkPreview {
  const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
  const title = metaContent(html, ["og:title", "twitter:title"]) ?? (titleTag ? decodeHtml(titleTag) : null);
  const image = absolutize(pageUrl, metaContent(html, ["og:image", "twitter:image"]));
  const siteName = metaContent(html, ["og:site_name"]) ?? hostnameFromUrl(pageUrl);
  return {
    url: pageUrl,
    title,
    image,
    siteName,
    ok: Boolean(title || image || siteName),
  };
}

export function isPrivateIp(ip: string): boolean {
  const value = ip.toLowerCase();
  if (value === "::1" || value === "0.0.0.0") return true;
  if (value.startsWith("127.") || value.startsWith("10.") || value.startsWith("192.168.") || value.startsWith("169.254.")) {
    return true;
  }
  const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIp(mapped[1]);
  const octets = value.split(".").map((part) => Number(part));
  if (octets.length === 4 && octets.every((part) => Number.isInteger(part))) {
    if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
    if (octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127) return true;
  }
  if (value.startsWith("fc") || value.startsWith("fd") || value.startsWith("fe80:")) return true;
  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }
  if (host === "metadata.google.internal") return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) && isPrivateIp(host)) return true;
  return false;
}

export function assertPublicHttpUrl(raw: string): URL {
  const parsed = new URL(raw);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http and https links can be previewed.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Links with credentials cannot be previewed.");
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error("That host cannot be previewed.");
  }
  return parsed;
}

export const LINK_PREVIEW_FETCH_TIMEOUT_MS = FETCH_TIMEOUT_MS;
export const LINK_PREVIEW_MAX_HTML_BYTES = MAX_HTML_BYTES;
export const LINK_PREVIEW_MAX_REDIRECTS = MAX_REDIRECTS;
