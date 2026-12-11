/** Attesa: un foglio che si apre, con scritto cosa sta succedendo in questo momento. */
export default function Making({ label, failed = false }: { label: string; failed?: boolean }) {
  return (
    <div className={`making${failed ? " bad" : ""}`} role="status" aria-live="polite">
      <span className="sheet-fold" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}
