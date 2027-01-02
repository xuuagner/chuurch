import {
  assertPublicHttpUrl,
  fallbackPreview,
  isPrivateIp,
  LINK_PREVIEW_FETCH_TIMEOUT_MS,
  LINK_PREVIEW_MAX_HTML_BYTES,
  LINK_PREVIEW_MAX_REDIRECTS,
  parseOpenGraph,
  type LinkPreview,
} from "./link-preview";

async function resolvePublicHost(hostname: string): Promise<void> {
  const { lookup } = await import("node:dns/promises");
  const results = await lookup(hostname, { all: true });
  if (results.length === 0) throw new Error("That host could not be resolved.");
  for (const result of results) {
    if (isPrivateIp(result.address)) {
      throw new Error("That host cannot be previewed.");
    }
  }
}

async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > LINK_PREVIEW_MAX_HTML_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(Math.min(total, LINK_PREVIEW_MAX_HTML_BYTES));
  let offset = 0;
  for (const chunk of chunks) {
    const slice = chunk.byteLength + offset > merged.length ? chunk.subarray(0, merged.length - offset) : chunk;
    merged.set(slice, offset);
    offset += slice.byteLength;
    if (offset >= merged.length) break;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

export async function fetchLinkPreview(rawUrl: string): Promise<LinkPreview> {
  let current = assertPublicHttpUrl(rawUrl);

  for (let hop = 0; hop <= LINK_PREVIEW_MAX_REDIRECTS; hop += 1) {
    await resolvePublicHost(current.hostname);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LINK_PREVIEW_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(current.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "User-Agent": "chuurch-link-preview/1.0",
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return fallbackPreview(rawUrl);
        current = assertPublicHttpUrl(new URL(location, current).toString());
        continue;
      }

      if (!response.ok) return fallbackPreview(rawUrl);
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("html") && !contentType.includes("xml") && contentType !== "") {
        return fallbackPreview(current.toString());
      }
      const html = await readLimited(response);
      const preview = parseOpenGraph(html, current.toString());
      return { ...preview, url: rawUrl };
    } catch {
      return fallbackPreview(rawUrl);
    } finally {
      clearTimeout(timer);
    }
  }

  return fallbackPreview(rawUrl);
}
