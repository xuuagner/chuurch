import { splitBodyLinks } from "@/lib/updates";

export function UpdateBody({ body }: { body: string }) {
  const paragraphs = body.split(/\n{2,}/);
  return (
    <div className="update-body">
      {paragraphs.map((paragraph, index) => (
        <p key={`${index}-${paragraph.slice(0, 12)}`} className="whitespace-pre-wrap text-sm leading-6 text-[var(--text)]">
          {splitBodyLinks(paragraph).map((segment, segmentIndex) =>
            segment.type === "link" ? (
              <a
                key={`${segmentIndex}-${segment.value}`}
                href={segment.value}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--accent)] underline-offset-2 hover:underline"
              >
                {segment.value}
              </a>
            ) : (
              <span key={`${segmentIndex}-text`}>{segment.value}</span>
            ),
          )}
        </p>
      ))}
    </div>
  );
}
