import { canUseNativeShare, postPermalink } from "./media";

export type SharePostResult = "shared" | "copied" | "cancelled" | "prompted";

export async function sharePostLink(options: {
  postId: string;
  title: string;
  path?: string;
  origin?: string;
  share?: typeof navigator.share;
  canShare?: typeof navigator.canShare;
  writeText?: (value: string) => Promise<void>;
  promptCopy?: (url: string) => void;
}): Promise<SharePostResult> {
  const origin = options.origin ?? window.location.origin;
  const url = options.path
    ? `${origin.replace(/\/+$/, "")}${options.path.startsWith("/") ? options.path : `/${options.path}`}`
    : postPermalink(origin, options.postId);
  const payload = { title: options.title, url, text: options.title };
  const shareFn = "share" in options ? options.share : globalThis.navigator?.share;
  const canShareFn = "canShare" in options ? options.canShare : globalThis.navigator?.canShare;

  if (canUseNativeShare(shareFn, canShareFn, payload) && shareFn) {
    try {
      await shareFn.call(globalThis.navigator, payload);
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return "cancelled";
      }
    }
  }

  try {
    const writeText = options.writeText ?? ((value: string) => navigator.clipboard.writeText(value));
    await writeText(url);
    return "copied";
  } catch {
    const promptCopy =
      options.promptCopy ??
      ((value: string) => {
        window.prompt("Copy this link", value);
      });
    promptCopy(url);
    return "prompted";
  }
}
