import React, { useEffect } from 'react';

/** Error dialog that always sits above other dialogs, so failures are never hidden behind a form. */
export default function ErrorPopup({ message, onClose, title = 'Something went wrong' }) {
  useEffect(() => {
    if (!message) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [message, onClose]);

  if (!message) return null;
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(11,15,26,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ background: '#fff', borderRadius: 14, maxWidth: 440, width: '100%', padding: 24, boxShadow: '0 20px 50px rgba(0,0,0,.3)', borderTop: '5px solid #dc2626' }}
      >
        <h3 style={{ margin: '0 0 8px', color: '#991b1b', fontSize: '1.05rem', fontWeight: 800 }}>{title}</h3>
        <p style={{ margin: '0 0 18px', color: '#334155', fontSize: '.92rem', lineHeight: 1.5 }}>{message}</p>
        <div style={{ textAlign: 'right' }}>
          <button type="button" autoFocus onClick={onClose} style={{ background: '#0f172a', color: '#fff', border: 0, borderRadius: 8, padding: '9px 22px', fontWeight: 700, cursor: 'pointer' }}>OK</button>
        </div>
      </div>
    </div>
  );
}
