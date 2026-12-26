import { avatarMonogram } from "@/lib/avatars";

export function Avatar({
  src,
  handle,
  size = 20,
}: {
  src?: string | null;
  handle?: string | null;
  size?: number;
}) {
  const label = handle ? `@${handle}` : "Avatar";
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.45)) }}
      aria-hidden={src ? undefined : true}
      title={label}
    >
      {src ? <img src={src} alt="" /> : avatarMonogram(handle)}
    </span>
  );
}
