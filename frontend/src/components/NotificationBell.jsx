import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../utils/api';
import { IconBell } from './icons/AdminIcons';

const POLL_MS = 60000;

function ago(date) {
  const s = Math.max(1, Math.floor((Date.now() - new Date(date).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

/** Staff notification centre: unread badge, recent items, mark-as-read, click-through. */
function NotificationBell() {
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    try { setData(await apiRequest('/notifications?format=full')); } catch { /* keep the last list */ }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const readAll = async () => {
    try { await apiRequest('/notifications/read-all', { method: 'POST' }); } catch { /* ignore */ }
    load();
  };

  const openItem = async (n) => {
    if (!n.isRead && !n.read) {
      try { await apiRequest(`/notifications/${n.id}/read`, { method: 'PATCH' }); } catch { /* ignore */ }
      load();
    }
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  return (
    <div ref={boxRef} style={{ position: 'relative' }}>
      <button className="ap-bell" onClick={() => { setOpen(!open); if (!open) load(); }} aria-label={`Notifications${data.unread ? `, ${data.unread} unread` : ''}`}>
        <IconBell size={18} />
        {data.unread > 0 && <span className="ap-bell-badge">{data.unread > 99 ? '99+' : data.unread}</span>}
      </button>
      {open && (
        <div className="ap-bell-panel">
          <div className="ap-bell-head">
            <strong>Notifications</strong>
            {data.unread > 0 && <button onClick={readAll} className="ap-link-btn">Mark all read</button>}
          </div>
          {data.items.length === 0 && <div className="ap-bell-empty">You are all caught up.</div>}
          {data.items.slice(0, 20).map((n) => {
            const unread = !(n.isRead || n.read);
            return (
              <button key={n.id} className={`ap-bell-item${unread ? ' unread' : ''}`} onClick={() => openItem(n)}>
                <span>{n.content || n.message}</span>
                <small>{ago(n.createdAt)}</small>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
