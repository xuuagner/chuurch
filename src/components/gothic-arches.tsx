function ArchSvg() {
  return (
    <svg viewBox="0 0 180 720" fill="none" aria-hidden="true" className="h-full w-full">
      <path
        d="M28 708 V168 C28 78 90 18 90 18 C90 18 152 78 152 168 V708"
        stroke="currentColor"
        strokeWidth="1"
      />
      <path
        d="M48 708 V188 C48 112 90 62 90 62 C90 62 132 112 132 188 V708"
        stroke="currentColor"
        strokeWidth="0.75"
      />
      <path d="M90 18 V62" stroke="currentColor" strokeWidth="0.75" />
    </svg>
  );
}

export function GothicArches() {
  return (
    <div className="gothic-arches" aria-hidden="true">
      <div className="gothic-arch gothic-arch-left">
        <ArchSvg />
      </div>
      <div className="gothic-arch gothic-arch-right">
        <ArchSvg />
      </div>
    </div>
  );
}

export function MastheadEmblem() {
  return (
    <svg width="28" height="22" viewBox="0 0 28 22" fill="none" aria-hidden="true">
      <path
        d="M3 21 V9.5 C3 4.4 14 1 14 1 C14 1 25 4.4 25 9.5 V21"
        stroke="var(--accent)"
        strokeWidth="1.1"
      />
      <path d="M14 1 V6.5" stroke="var(--accent)" strokeWidth="1.1" />
    </svg>
  );
}
