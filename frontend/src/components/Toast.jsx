import React, { useEffect } from 'react';

/** Success toast: slides in at the top right, then dismisses itself. */
export default function Toast({ message, onClose, duration = 4500 }) {
  useEffect(() => {
    if (!message) return undefined;
    const t = setTimeout(onClose, duration);
    return () => clearTimeout(t);
  }, [message, onClose, duration]);

  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      style={{ position: 'fixed', top: 20, right: 20, zIndex: 2500, maxWidth: 'min(380px, calc(100vw - 40px))', display: 'flex', alignItems: 'flex-start', gap: 10, background: '#ffffff', color: '#0f172a', border: '1px solid #a7f3d0', borderLeft: '5px solid #059669', borderRadius: 10, padding: '12px 14px', boxShadow: '0 10px 30px rgba(15,23,42,.18)', fontSize: '.88rem', fontWeight: 600, lineHeight: 1.45 }}
    >
      <span style={{ color: '#059669', fontWeight: 800 }}>✓</span>
      <span style={{ flex: 1 }}>{message}</span>
      <button type="button" onClick={onClose} aria-label="Dismiss" style={{ background: 'none', border: 0, color: '#64748b', cursor: 'pointer', fontSize: '1rem', lineHeight: 1, padding: 0 }}>×</button>
    </div>
  );
}
