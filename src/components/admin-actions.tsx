"use client";

export function AdminActions({
  onHide,
  onDelete,
}: {
  onHide: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex gap-2">
      <button type="button" className="ghost-btn h-9 rounded-full px-3 text-xs" onClick={onHide}>
        Hide
      </button>
      <button type="button" className="ghost-btn h-9 rounded-full px-3 text-xs" onClick={onDelete}>
        Delete
      </button>
    </div>
  );
}
