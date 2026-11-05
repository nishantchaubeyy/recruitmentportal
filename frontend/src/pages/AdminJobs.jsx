import React, { useState, useEffect, useContext } from 'react';
import ErrorPopup from '../components/ErrorPopup';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../utils/api';
import { AuthContext } from '../context/AuthContext';

function AdminJobs() {
  const navigate = useNavigate();
  const { can } = useContext(AuthContext);
  const canApprove = can('vacancies.approve');
  const canManage = can('vacancies.manage');
  const [searchParams] = useSearchParams();

  const [vacancies, setVacancies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [searchQuery, setSearchQuery] = useState('');

  // Action Menu open ID
  const [actionMenuOpenId, setActionMenuOpenId] = useState(null);

  // Success / Notice Banner
  const [actionBanner, setActionBanner] = useState('');

  // Approval dialogs: send back (needs a reason) or extend the deadline (needs a date and a reason)
  const [dialog, setDialog] = useState(null); // { kind: 'reject' | 'extend', job }
  const [dialogForm, setDialogForm] = useState({ reason: '', deadline: '' });
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');

  useEffect(() => {
    fetchVacancies();
  }, [typeFilter, statusFilter, searchQuery]);

  const fetchVacancies = async () => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams();
      if (typeFilter) query.set('type', typeFilter);
      if (statusFilter) query.set('status', statusFilter);
      if (searchQuery) query.set('search', searchQuery);

      const data = await apiRequest(`/admin/vacancies?${query.toString()}`);
      setVacancies(Array.isArray(data) ? data : (data?.data || []));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (jobId, newStatus) => {
    setActionMenuOpenId(null);
    try {
      await apiRequest(`/admin/vacancies/${jobId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus })
      });

      setActionBanner(`Vacancy status changed to ${newStatus}.`);
      fetchVacancies();
      setTimeout(() => setActionBanner(''), 3000);
    } catch (err) {
      alert(`Error updating vacancy status: ${err.message}`);
    }
  };

  const flash = (text) => { setActionBanner(text); setTimeout(() => setActionBanner(''), 4000); };

  const approvalCall = async (job, action, body, fallback) => {
    setActionMenuOpenId(null);
    try {
      const res = await apiRequest(`/admin/vacancies/${job.id}/${action}`, { method: 'POST', body: JSON.stringify(body || {}) });
      flash(res.message || fallback);
      fetchVacancies();
      return true;
    } catch (err) {
      alert(err.message);
      return false;
    }
  };

  const openDialog = (kind, job) => {
    setActionMenuOpenId(null);
    setDialog({ kind, job });
    setDialogForm({ reason: '', deadline: '' });
    setDialogError('');
  };

  const submitDialog = async (e) => {
    e.preventDefault();
    setDialogBusy(true);
    setDialogError('');
    try {
      const body = dialog.kind === 'reject' ? { reason: dialogForm.reason } : { deadline: `${dialogForm.deadline}T23:59:59`, reason: dialogForm.reason };
      const res = await apiRequest(`/admin/vacancies/${dialog.job.id}/${dialog.kind === 'reject' ? 'reject' : 'extend-deadline'}`, { method: 'POST', body: JSON.stringify(body) });
      flash(res.message);
      setDialog(null);
      fetchVacancies();
    } catch (err) {
      setDialogError(err.message);
    } finally {
      setDialogBusy(false);
    }
  };

  const handleTriggerNotify = async (jobId, positionTitle) => {
    setActionMenuOpenId(null);
    try {
      const data = await apiRequest(`/admin/vacancies/${jobId}/notify-interested`, {
        method: 'POST'
      });

      setActionBanner(data.message || `Notifications sent to interested candidates for ${positionTitle}.`);
      fetchVacancies();
      setTimeout(() => setActionBanner(''), 4000);
    } catch (err) {
      alert(`Error triggering notification: ${err.message}`);
    }
  };

  return (
    <div className="aj-page" style={{ padding: '24px 32px' }}>
      <style>{`
        .aj-table-scroll { width: 100%; overflow-x: auto; overscroll-behavior-inline: contain; scrollbar-gutter: stable; }
        .aj-table-scroll.has-menu { padding-bottom: 270px; margin-bottom: -270px; }
        .aj-table { min-width: 1180px; }
        .aj-table th:last-child, .aj-table .aj-actions-cell { position: sticky !important; right: 0; z-index: 4; background: #fff !important; box-shadow: -8px 0 14px -14px rgba(15,23,42,.55); }
        .aj-table th:last-child { z-index: 5; background: #f8fafc !important; }
        @media (max-width: 760px) {
          .aj-page { padding: 14px 10px !important; }
          .aj-header { align-items: flex-start !important; flex-wrap: wrap; gap: 12px; margin-bottom: 16px !important; }
          .aj-header > div { min-width: 0; }
          .aj-create { width: 100%; box-sizing: border-box; text-align: center; }
          .aj-table-card { overflow: visible !important; border: 0 !important; box-shadow: none !important; background: transparent !important; }
          .aj-table-scroll, .aj-table-scroll.has-menu { overflow: visible; padding: 0; margin: 0; }
          .aj-table { display: block; width: 100% !important; min-width: 0; }
          .aj-table thead { display: none; }
          .aj-table tbody { display: grid; gap: 12px; }
          .aj-table tr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 14px; padding: 16px; border: 1px solid #e2e8f0 !important; border-radius: 14px; background: #fff; box-shadow: 0 4px 16px rgba(15,23,42,.06); }
          .aj-table td { display: block; min-width: 0; padding: 0 !important; border: 0 !important; text-align: left !important; overflow-wrap: anywhere; }
          .aj-table td::before { content: attr(data-label); display: block; margin-bottom: 4px; color: #64748b; font-size: .65rem; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; }
          .aj-table .aj-main-cell, .aj-table .aj-dept-cell, .aj-table .aj-actions-cell { grid-column: 1 / -1; }
          .aj-table .aj-actions-cell { position: relative !important; right: auto; z-index: auto; padding-top: 10px !important; border-top: 1px solid #eef2f7 !important; background: transparent !important; box-shadow: none; }
          .aj-action-button { width: 100%; min-height: 42px; }
          .aj-action-menu { position: static !important; width: 100% !important; margin-top: 8px; box-sizing: border-box; box-shadow: none !important; }
        }
      `}</style>
      {/* Top Header */}
      <div className="aj-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h2 style={{ margin: 0, color: '#0f172a', fontSize: '1.5rem', fontWeight: 800 }}>
            Vacancy Management
          </h2>
          <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: '0.88rem' }}>
            Create, publish, and manage teaching and non-teaching university recruitment openings
          </p>
        </div>

        <Link
          className="aj-create"
          to="/admin/jobs/create"
          style={{
            backgroundColor: '#0f172a',
            color: '#ffffff',
            padding: '10px 20px',
            borderRadius: '8px',
            textDecoration: 'none',
            fontWeight: 700,
            fontSize: '0.9rem',
            boxShadow: '0 2px 4px rgba(15,23,42,0.2)'
          }}
        >
          + Create Vacancy
        </Link>
      </div>

      {actionBanner && (
        <div style={{ backgroundColor: '#fef2f2', color: '#0f172a', border: '1px solid #fecaca', padding: '12px 16px', borderRadius: '8px', marginBottom: '20px', fontSize: '0.9rem', fontWeight: 600 }}>
          ✓ {actionBanner}
        </div>
      )}

      {/* Filter Control Bar */}
      <div style={{
        backgroundColor: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '12px',
        padding: '16px 20px',
        marginBottom: '20px',
        display: 'flex',
        gap: '16px',
        flexWrap: 'wrap',
        alignItems: 'center'
      }}>
        <div style={{ flex: '1 1 160px' }}>
          <label style={filterLabelStyle}>TYPE</label>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} style={selectStyle}>
            <option value="">All Types</option>
            <option value="TEACHING">Teaching</option>
            <option value="NON_TEACHING">Non-Teaching</option>
            <option value="CUSTOM">Customized</option>
          </select>
        </div>

        <div style={{ flex: '1 1 160px' }}>
          <label style={filterLabelStyle}>STATUS</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={selectStyle}>
            <option value="">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="PENDING_APPROVAL">Awaiting approval</option>
            <option value="PUBLISHED">Published</option>
            <option value="CLOSED">Closed</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>

        <div style={{ flex: '1 1 240px' }}>
          <label style={filterLabelStyle}>SEARCH VACANCIES</label>
          <input
            type="text"
            placeholder="Search reference #, position, department..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={inputSearchStyle}
          />
        </div>
      </div>

      {/* HR Vacancies Table */}
      <div className="aj-table-card" style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'visible', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748b', fontWeight: 600 }}>
            Loading vacancy openings...
          </div>
        ) : error ? (
          <div style={{ padding: '24px', textAlign: 'center', color: '#b91c1c', fontWeight: 600 }}>
            Error: {error}
          </div>
        ) : vacancies.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
            No vacancies found matching the selected criteria.
          </div>
        ) : (
          <div className={`aj-table-scroll${actionMenuOpenId ? ' has-menu' : ''}`}>
          <table className="aj-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 700 }}>
                <th style={thStyle}>Position & Ref #</th>
                <th style={thStyle}>School / Department</th>
                <th style={thStyle}>Type</th>
                <th style={thStyle}>Applications</th>
                <th style={thStyle}>Interested</th>
                <th style={thStyle}>Opening Date</th>
                <th style={thStyle}>Deadline</th>
                <th style={thStyle}>Status</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {vacancies.map((v) => (
                <tr key={v.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td className="aj-main-cell" data-label="Position & Ref #" style={tdStyle}>
                    <div style={{ fontWeight: 800, color: '#0f172a' }}>{v.position}</div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>Ref: {v.vacancyNumber}</div>
                  </td>
                  <td className="aj-dept-cell" data-label="School / Department" style={tdStyle}>
                    <div>{v.department}</div>
                    {v.school?.name && <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{v.school.name}</div>}
                  </td>
                  <td data-label="Type" style={tdStyle}>
                    <span style={{
                      backgroundColor: v.type === 'TEACHING' ? '#f1f5f9' : '#e0e7ff',
                      color: v.type === 'TEACHING' ? '#475569' : '#3730a3',
                      padding: '3px 8px',
                      borderRadius: '12px',
                      fontSize: '0.74rem',
                      fontWeight: 800
                    }}>
                      {v.type === 'CUSTOM' ? (v.customLabel || v.customCategory || 'Customized') : v.type}
                    </span>
                  </td>
                  <td data-label="Applications" style={tdStyle}>
                    <span style={{ fontWeight: 700, color: '#0f172a' }}>{v.applicationsCount || 0}</span>
                  </td>
                  <td data-label="Interested" style={tdStyle}>
                    <Link
                      to={`/admin/vacancy-interests?position=${encodeURIComponent(v.position)}`}
                      style={{ fontWeight: 700, color: '#0f172a', textDecoration: 'none' }}
                      title="View interested candidates"
                    >
                      {v.interestCount || 0}
                    </Link>
                  </td>
                  <td data-label="Opening Date" style={tdStyle}>
                    {new Date(v.openingDate || v.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </td>
                  <td data-label="Deadline" style={tdStyle}>
                    {new Date(v.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </td>
                  <td data-label="Status" style={tdStyle}>
                    <StatusBadge status={v.status} isOpen={v.isApplicationOpen} />
                    {v.status === 'DRAFT' && v.approvalNote && (
                      <div style={{ fontSize: '0.74rem', color: '#b45309', marginTop: 4, maxWidth: 200 }} title={v.approvalNote}>Sent back: {v.approvalNote}</div>
                    )}
                    {v.autoClosedAt && v.status === 'CLOSED' && <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4 }}>Closed automatically at deadline</div>}
                  </td>
                  <td className="aj-actions-cell" data-label="Actions" style={{ ...tdStyle, textAlign: 'right' }}>
                    {/* Three Dot Action Menu Button */}
                    <button
                      className="aj-action-button"
                      onClick={() => setActionMenuOpenId(actionMenuOpenId === v.id ? null : v.id)}
                      style={{
                        backgroundColor: '#f1f5f9',
                        border: '1px solid #cbd5e1',
                        borderRadius: '6px',
                        padding: '4px 10px',
                        fontSize: '1rem',
                        cursor: 'pointer',
                        fontWeight: 'bold'
                      }}
                    >
                      ⋮
                    </button>

                    {/* Popover Action Menu */}
                    {actionMenuOpenId === v.id && (
                      <div className="aj-action-menu" style={menuStyle}>
                        <div style={menuItemStyle} onClick={() => navigate(`/admin/jobs/${v.id}`)}>
                          View Details
                        </div>
                        <div style={menuItemStyle} onClick={() => navigate(`/admin/jobs/edit/${v.id}`)}>
                          Edit Vacancy
                        </div>
                        {v.status === 'DRAFT' && canManage && (
                          canApprove
                            ? <div style={menuItemStyle} onClick={() => handleStatusChange(v.id, 'PUBLISHED')}>Publish</div>
                            : <div style={menuItemStyle} onClick={() => approvalCall(v, 'submit-approval', {}, 'Sent for approval.')}>Submit for approval</div>
                        )}
                        {v.status === 'PENDING_APPROVAL' && canApprove && (
                          <>
                            <div style={{ ...menuItemStyle, color: '#065f46' }} onClick={() => approvalCall(v, 'approve', {}, 'Approved and published.')}>Approve &amp; publish</div>
                            <div style={{ ...menuItemStyle, color: '#b45309' }} onClick={() => openDialog('reject', v)}>Send back…</div>
                          </>
                        )}
                        {['PUBLISHED', 'CLOSED'].includes(v.status) && canApprove && (
                          <div style={menuItemStyle} onClick={() => openDialog('extend', v)}>Extend deadline…</div>
                        )}
                        {['CLOSED', 'ARCHIVED'].includes(v.status) && canApprove && (
                          <div style={menuItemStyle} onClick={() => handleStatusChange(v.id, 'PUBLISHED')}>Re-publish</div>
                        )}
                        {!['CLOSED', 'PENDING_APPROVAL'].includes(v.status) && (
                          <div style={menuItemStyle} onClick={() => handleStatusChange(v.id, 'CLOSED')}>
                            Mark Closed
                          </div>
                        )}
                        {v.status !== 'ARCHIVED' && (
                          <div style={menuItemStyle} onClick={() => handleStatusChange(v.id, 'ARCHIVED')}>
                            Archive
                          </div>
                        )}
                        <hr style={{ margin: '4px 0', border: 'none', borderTop: '1px solid #f1f5f9' }} />
                        <div style={{ ...menuItemStyle, color: '#0f172a' }} onClick={() => handleTriggerNotify(v.id, v.position)}>
                          Notify Interested ({v.interestCount || 0})
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      <ErrorPopup message={dialogError} onClose={() => setDialogError('')} />

      {dialog && (
        <div className="ap-modal-bg" onClick={() => setDialog(null)}>
          <form className="ap-modal" onClick={(e) => e.stopPropagation()} onSubmit={submitDialog}>
            <h3>{dialog.kind === 'reject' ? 'Send back for changes' : 'Extend deadline'}</h3>
            <p className="ap-hint" style={{ marginTop: 0 }}>{dialog.job.position} &middot; {dialog.job.vacancyNumber}</p>
            {dialogError && <div className="ap-alert err">{dialogError}</div>}
            {dialog.kind === 'extend' && (
              <div className="ap-field">
                <label>New deadline *</label>
                <input type="date" value={dialogForm.deadline} onChange={(e) => setDialogForm({ ...dialogForm, deadline: e.target.value })} required />
                <div className="ap-hint">Current deadline: {new Date(dialog.job.deadline).toLocaleDateString('en-IN', { dateStyle: 'medium' })}. A closed vacancy is re-opened.</div>
              </div>
            )}
            <div className="ap-field">
              <label>{dialog.kind === 'reject' ? 'What needs to change? *' : 'Reason for the extension *'}</label>
              <textarea rows={3} value={dialogForm.reason} onChange={(e) => setDialogForm({ ...dialogForm, reason: e.target.value })} required style={{ width: '100%', padding: 10, boxSizing: 'border-box' }} />
              {dialog.kind === 'extend' && <div className="ap-hint">Recorded in the vacancy history and the audit log.</div>}
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="ap-btn ghost" onClick={() => setDialog(null)}>Cancel</button>
              <button className="ap-btn solid" disabled={dialogBusy}>{dialog.kind === 'reject' ? 'Send back' : 'Extend'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status, isOpen }) {
  let style = { padding: '4px 10px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 800 };
  if (status === 'PUBLISHED') {
    if (isOpen) {
      return <span style={{ ...style, backgroundColor: '#fef2f2', color: '#0f172a', border: '1px solid #fecaca' }}>PUBLISHED (OPEN)</span>;
    }
    return <span style={{ ...style, backgroundColor: '#fee2e2', color: '#991b1b' }}>PUBLISHED (EXPIRED)</span>;
  }
  if (status === 'PENDING_APPROVAL') {
    return <span style={{ ...style, backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }}>AWAITING APPROVAL</span>;
  }
  if (status === 'DRAFT') {
    return <span style={{ ...style, backgroundColor: '#f1f5f9', color: '#475569' }}>DRAFT</span>;
  }
  if (status === 'CLOSED') {
    return <span style={{ ...style, backgroundColor: '#fee2e2', color: '#991b1b' }}>CLOSED</span>;
  }
  return <span style={{ ...style, backgroundColor: '#f3e8ff', color: '#6b21a8' }}>ARCHIVED</span>;
}

const filterLabelStyle = {
  display: 'block',
  fontSize: '0.74rem',
  fontWeight: 800,
  color: '#475569',
  marginBottom: '4px'
};

const selectStyle = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: '6px',
  border: '1px solid #cbd5e1',
  fontSize: '0.88rem',
  color: '#0f172a',
  backgroundColor: '#ffffff'
};

const inputSearchStyle = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: '6px',
  border: '1px solid #cbd5e1',
  fontSize: '0.88rem',
  color: '#0f172a',
  backgroundColor: '#ffffff',
  boxSizing: 'border-box'
};

const thStyle = {
  padding: '14px 16px',
  borderBottom: '1px solid #e2e8f0'
};

const tdStyle = {
  padding: '14px 16px',
  verticalAlign: 'middle'
};

const menuStyle = {
  position: 'absolute',
  right: '16px',
  top: '40px',
  backgroundColor: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: '8px',
  boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
  zIndex: 100,
  width: '180px',
  padding: '6px 0',
  textAlign: 'left'
};

const menuItemStyle = {
  padding: '8px 14px',
  fontSize: '0.85rem',
  fontWeight: 600,
  color: '#334155',
  cursor: 'pointer'
};

export default AdminJobs;
