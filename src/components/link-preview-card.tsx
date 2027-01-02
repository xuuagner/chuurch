import type { UpdatePost } from "@/lib/types";

export function LinkPreviewCard({ update }: { update: UpdatePost }) {
  if (!update.link_url) return null;
  const headline = update.link_title?.trim() || update.link_url;
  const site = update.link_site_name?.trim();

  return (
    <a
      href={update.link_url}
      target="_blank"
      rel="noopener noreferrer"
      className="link-preview"
    >
      {update.link_image ? (
        <img src={update.link_image} alt="" className="link-preview-image" />
      ) : null}
      <span className="link-preview-copy">
        {site ? <span className="link-preview-site">{site}</span> : null}
        <span className="link-preview-title">{headline}</span>
        {!update.link_title && headline !== update.link_url ? (
          <span className="link-preview-fallback">{update.link_url}</span>
        ) : null}
      </span>
    </a>
  );
}
