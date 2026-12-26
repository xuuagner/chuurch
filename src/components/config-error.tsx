import { CONFIG_ERROR_MESSAGE, CONFIG_ERROR_TITLE } from "@/lib/config";

export function ConfigErrorState() {
  return (
    <div className="feed-shell pt-10">
      <div className="rounded-[4px] border border-[var(--frame-gold)] bg-[var(--bg-card)] p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">Configuration</p>
        <h1 className="mt-3 text-2xl font-semibold">{CONFIG_ERROR_TITLE}</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--muted)]">{CONFIG_ERROR_MESSAGE}</p>
      </div>
    </div>
  );
}
