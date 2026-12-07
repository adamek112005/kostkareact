import Modal from './Modal.jsx';

const stayOpen = () => {};

export default function CubeInactivityDialog({ seconds, onConfirm, running }) {
  return <Modal title="Are you still here?" onClose={stayOpen} showHeader={false} className="inactivity-window" backdropClassName="inactivity-backdrop">
    <svg className="inactivity-cubert" viewBox="0 0 160 150" role="img" aria-label="Sad Cubert">
      <path d="M22 35 80 10 138 35 80 60Z" fill="#f8fafc" stroke="#111827" strokeWidth="5" strokeLinejoin="round" />
      <path d="M22 35 80 60 80 132 22 107Z" fill="#22c55e" stroke="#111827" strokeWidth="5" strokeLinejoin="round" />
      <path d="M80 60 138 35 138 107 80 132Z" fill="#ef4444" stroke="#111827" strokeWidth="5" strokeLinejoin="round" />
      <path d="M41 27 99 52M61 18l58 25M42 44v72M61 52v72M22 59l58 25M22 83l58 25M99 52v72M119 44v72M80 84l58-25M80 108l58-25" fill="none" stroke="#111827" strokeWidth="3" />
      <path d="M34 65l11-3M58 67l11 6" fill="none" stroke="#111827" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="40" cy="75" rx="4" ry="6" fill="#111827" /><ellipse cx="64" cy="82" rx="4" ry="6" fill="#111827" />
      <path d="M42 105 Q52 94 63 109" fill="none" stroke="#111827" strokeWidth="4" strokeLinecap="round" />
      <path d="M69 89q7 8 0 10q-6-2 0-10" fill="#7dd3fc" />
    </svg>
    <h2>Are you still here?</h2>
    <p>Cube disconnects in <strong>{seconds}s</strong></p>
    {running && <p>The current solve will be marked DNF.</p>}
    <button className="inactivity-yes" onClick={onConfirm}>Yes</button>
  </Modal>;
}
