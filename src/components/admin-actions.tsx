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
      <button type="button" className="card-action" onClick={onHide}>
        Hide
      </button>
      <button type="button" className="card-action" onClick={onDelete}>
        Delete
      </button>
    </div>
  );
}
