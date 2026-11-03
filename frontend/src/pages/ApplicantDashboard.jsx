import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiRequest, API_URL, downloadFile } from '../utils/api';
import { statusLabel, statusBadgeClass, APPLICATION_STATUS } from '../utils/status';
import './ApplicantDashboard.css';

// Safe JSON parser helper
const parseField = (field, fallback) => {
  if (field === undefined || field === null || field === '') return fallback;
  if (typeof field === 'object') return field;
  try { return JSON.parse(field); } catch { return fallback; }
};

/**
 * Calculates countdown string from now until interview date/time.
 */
function getCountdown(dateVal) {
  if (!dateVal) return null;
  const target = new Date(dateVal);
  if (isNaN(target.getTime())) return null;
  const now = new Date();
  const diffMs = target - now;

  if (diffMs <= -2 * 60 * 60 * 1000) {
    return { text: 'Completed', isPast: true, urgent: false };
  }
  if (diffMs < 0) {
    return { text: 'Happening Now', isPast: false, urgent: true };
  }

  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

  if (days > 0) {
    return { text: `${days}d ${hours}h remaining`, isPast: false, urgent: false };
  }
  if (hours > 0) {
    return { text: `${hours}h ${minutes}m remaining`, isPast: false, urgent: hours < 2 };
  }
  return { text: `${minutes}m remaining`, isPast: false, urgent: true };
}

function ApplicantDashboard() {
  const [applications, setApplications] = useState([]);
  const [selectedAppIndex, setSelectedAppIndex] = useState(0);
  const [interviews, setInterviews] = useState([]);
  const [docRequests, setDocRequests] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [offers, setOffers] = useState([]);
  const [notice, setNotice] = useState(null); // { kind, text } for offer / RSVP answers

  const loadOffers = () => apiRequest('/offers/my').then((o) => setOffers(Array.isArray(o) ? o : [])).catch(() => {});
  useEffect(() => { loadOffers(); }, []);

  const answerOffer = async (offer, response) => {
    let reason = '';
    if (response === 'DECLINED') {
      reason = window.prompt('Please tell us briefly why you are declining (optional):') ?? null;
      if (reason === null) return;
    } else if (!window.confirm(`Accept the offer of ${offer.designation}?`)) {
      return;
    }
    try {
      const res = await apiRequest(`/offers/${offer.id}/respond`, { method: 'POST', body: JSON.stringify({ response, reason }) });
      setNotice({ kind: 'ok', text: res.message });
      loadOffers();
    } catch (err) {
      setNotice({ kind: 'err', text: err.message });
    }
  };

  const answerInterview = async (interview, response) => {
    let note = '';
    if (response === 'DECLINED') {
      note = window.prompt('Please tell us why you cannot attend, so HR can offer another slot:');
      if (!note || !note.trim()) return;
    }
    try {
      await apiRequest(`/interviews/${interview.id}/rsvp`, { method: 'POST', body: JSON.stringify({ response, note }) });
      setNotice({ kind: 'ok', text: response === 'CONFIRMED' ? 'Thank you, your attendance is confirmed.' : 'Your reply has been sent to the recruitment cell.' });
      const fresh = await apiRequest('/interviews/my');
      setInterviews(Array.isArray(fresh) ? fresh : []);
    } catch (err) {
      setNotice({ kind: 'err', text: err.message });
    }
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    let isMounted = true;
    async function fetchData(background = false) {
      try {
        if (!background) setLoading(true);
        const [appsData, interviewsData, docsData, notifData] = await Promise.all([
          apiRequest('/applications/my').catch(() => []),
          apiRequest('/interviews/my').catch(() => []),
          apiRequest('/documents/my').catch(() => []),
          apiRequest('/notifications').catch(() => [])
        ]);

        if (isMounted) {
          const loadedApps = Array.isArray(appsData) ? appsData : (appsData?.data || []);
          setApplications(loadedApps);
          setInterviews(Array.isArray(interviewsData) ? interviewsData : []);
          setDocRequests(Array.isArray(docsData) ? docsData : []);
          setNotifications(Array.isArray(notifData) ? notifData : (notifData?.data || []));
        }
      } catch (err) {
        if (isMounted) setError(err.message || 'Failed to load dashboard data');
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    fetchData();

    // Status changes made by HR show up without a manual reload: poll while the tab is visible
    // and refresh as soon as the applicant returns to it.
    const timer = setInterval(() => { if (!document.hidden) fetchData(true); }, 60000);
    const onVisible = () => { if (!document.hidden) fetchData(true); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      isMounted = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const handleMarkAsRead = async (id) => {
    try {
      await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n));
    } catch (err) {
      console.error('Failed to mark read:', err);
    }
  };

  const handleDownloadFile = async (e, applicationId, docId, filename) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${API_URL}/applications/${applicationId}/documents/${docId}/download`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) throw new Error('Failed to retrieve file.');
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'document.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert(err.message || 'File download failed.');
    }
  };

  // Active Document Requests strictly requested by HR with real items
  const pendingDocRequests = (Array.isArray(docRequests) ? docRequests : []).filter(
    r => r && typeof r === 'object' && ['PENDING', 'PARTIALLY_UPLOADED', 'REJECTED'].includes(r.status) && Array.isArray(r.items) && r.items.length > 0
  );
  const upcomingInterviews = (Array.isArray(interviews) ? interviews : []).filter(
    i => i && typeof i === 'object' && i.status !== 'CANCELLED'
  );

  const selectedApp = applications[selectedAppIndex] || applications[0] || null;

  // Parsed sections of the active application
  const personal = selectedApp ? parseField(selectedApp.personalInfo, {}) : {};
  const contact = selectedApp ? parseField(selectedApp.contactDetails, {}) : {};
  const qualifications = selectedApp ? parseField(selectedApp.qualifications, []) : [];
  const experience = selectedApp ? parseField(selectedApp.experience, []) : [];
  const research = selectedApp ? parseField(selectedApp.researchDetails, {}) : {};
  const documents = selectedApp && Array.isArray(selectedApp.documents) ? selectedApp.documents : [];

  const displayTitle = (personal.title && personal.title !== 'Select' && personal.title !== 'Select Title' && personal.title !== 'Select...') ? personal.title : '';
  const candidateFullName = [displayTitle, personal.firstName, personal.middleName, personal.lastName].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim() || selectedApp?.applicant?.name || 'Applicant';
  const candidateEmail = personal.email || contact.email || selectedApp?.applicant?.user?.email || 'N/A';
  const candidateMobile = contact.mobile || personal.mobile || selectedApp?.applicant?.mobile || 'N/A';
  const positionTitle = selectedApp?.job?.position || personal.postAppliedFor || 'Position not specified';
  const departmentName = selectedApp?.job?.department || selectedApp?.job?.school?.name || personal.faculty || 'D Y Patil International University';
  const isTeaching = selectedApp?.job?.type === 'TEACHING' || (personal.faculty && !personal.faculty.includes('NON-TEACHING'));
  const isDraft = selectedApp?.status === APPLICATION_STATUS.DRAFT;

  return (
    <div className="ad-page" style={{ maxWidth: '1100px', margin: '0 auto', padding: '24px 16px' }}>
      {/* HEADER */}
      <div className="ad-header" style={{ marginBottom: '20px' }}>
        <Link
          to="/"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginBottom: '12px', padding: '7px 14px', border: '1px solid #cbd5e1', borderRadius: '8px', background: '#ffffff', color: '#078052', fontSize: '0.86rem', fontWeight: 700, textDecoration: 'none' }}
        >
          <span aria-hidden="true">&larr;</span> Back to Home
        </Link>
        <h1 className="ad-title" style={{ fontSize: '1.65rem', fontWeight: 800, color: '#0f172a', margin: '0 0 6px 0' }}>
          Applicant Portal Dashboard
        </h1>
        <p className="ad-subtitle" style={{ fontSize: '0.92rem', color: '#64748b', margin: 0 }}>
          Track your application review status, scheduled interviews, and verified records.
        </p>
      </div>

      {error && (
        <div style={{ padding: '12px 16px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', borderRadius: '8px', marginBottom: '20px', fontSize: '13.5px' }}>
          {error}
        </div>
      )}

      {/* ============================================================== */}
      {/* DOCUMENT REQUEST ALERT - strictly when HR requested documents */}
      {/* ============================================================== */}
      {pendingDocRequests.length > 0 && (
        <div className="ad-alert-card" style={{ marginBottom: '24px' }}>
          <span className="ad-alert-tag">Action required</span>
          <h2>Upload original verification documents</h2>
          <p>
            HR has reviewed your application and requested original marksheets and certificates
            through the portal before the deadline.
          </p>
          <Link
            to="/applicant/documents"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: '#078052',
              color: '#FF8A00',
              fontWeight: 800,
              fontSize: '0.86rem',
              padding: '10px 20px',
              borderRadius: '8px',
              textDecoration: 'none',
              boxShadow: '0 2px 8px rgba(8,128,82, 0.3)'
            }}
          >
            Upload documents &rarr;
          </Link>
        </div>
      )}

      {notice && (
        <div style={{ padding: '12px 16px', borderRadius: 10, marginBottom: 16, fontWeight: 600, fontSize: '.9rem', background: notice.kind === 'ok' ? '#ecfdf5' : '#fef2f2', color: notice.kind === 'ok' ? '#065f46' : '#991b1b', border: `1px solid ${notice.kind === 'ok' ? '#a7f3d0' : '#fecaca'}` }}>
          {notice.text}
        </div>
      )}

      {/* ============================================================== */}
      {/* MY OFFERS */}
      {/* ============================================================== */}
      {offers.length > 0 && (
        <div className="ad-section" style={{ marginBottom: '24px' }}>
          <div className="ad-section-header">
            <div className="ad-section-title-wrap">
              <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>My Offers</h3>
            </div>
          </div>
          {offers.map((o) => (
            <div key={o.id} className="ad-interview-card" style={{ marginBottom: 12 }}>
              <div className="ad-interview-meta">
                <span className="ad-chip">Offer of appointment</span>
                <span className="ad-chip" style={o.status === 'OFFERED' ? { background: '#fef3c7', color: '#92400e' } : undefined}>
                  {{ OFFERED: 'Awaiting your reply', ACCEPTED: 'Accepted', DECLINED: 'Declined', JOINED: 'Joined' }[o.status] || o.status}
                </span>
              </div>
              <h4>{o.designation}</h4>
              <p className="ad-role">{o.application?.job?.position} &middot; {o.application?.job?.department}</p>
              <div className="ad-detail-row">
                {o.salary && <div className="ad-detail-item">Pay: <strong>{o.salary}</strong></div>}
                {o.joiningDate && <div className="ad-detail-item">Joining: <strong>{new Date(o.joiningDate).toLocaleDateString('en-IN', { dateStyle: 'long' })}</strong></div>}
                {o.respondBy && o.status === 'OFFERED' && <div className="ad-detail-item">Reply by: <strong>{new Date(o.respondBy).toLocaleDateString('en-IN', { dateStyle: 'long' })}</strong></div>}
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
                <button className="btn btn-outline btn-sm" onClick={() => downloadFile(`/offers/${o.id}/letter`, 'offer-letter.pdf').catch((e) => setNotice({ kind: 'err', text: e.message }))}>Download offer letter</button>
                {o.status === 'OFFERED' && (
                  <>
                    <button className="btn btn-primary btn-sm" onClick={() => answerOffer(o, 'ACCEPTED')}>Accept offer</button>
                    <button className="btn btn-outline btn-sm" onClick={() => answerOffer(o, 'DECLINED')}>Decline</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ============================================================== */}
      {/* MY SCHEDULED INTERVIEWS */}
      {/* ============================================================== */}
      {upcomingInterviews.length > 0 && (
        <div className="ad-section" style={{ marginBottom: '24px' }}>
          <div className="ad-section-header">
            <div className="ad-section-title-wrap">
              <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>My Scheduled Interviews</h3>
              <span className="ad-count">({upcomingInterviews.length})</span>
            </div>
          </div>

          {upcomingInterviews.map((interview) => {
            const rawDate = interview.scheduledAt || interview.date;
            const countdown = getCountdown(rawDate);
            const meetingUrl = interview.meetingLink || interview.zoomJoinUrl || interview.zoomLink;
            const parsedDate = rawDate ? new Date(rawDate) : null;
            const formattedDate = parsedDate && !isNaN(parsedDate.getTime())
              ? parsedDate.toLocaleDateString('en-IN', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric'
                })
              : 'Date communicated via email';
            const formattedTime = interview.time || (parsedDate && !isNaN(parsedDate.getTime())
              ? parsedDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
              : 'As communicated');
            const pos = interview.application?.job?.position || interview.job?.position || 'Position not specified';
            const dept = interview.application?.job?.department || interview.job?.department || 'D Y Patil International University';
            const panelName = interview.panel?.name || interview.interviewerName || 'Recruitment Cell Panel';

            return (
              <div key={interview.id} className="ad-interview-card" style={{ marginBottom: '12px' }}>
                <div className="ad-interview-meta">
                  <span className="ad-chip">Interview</span>
                  <span className="ad-chip">{interview.panel?.name || interview.round || 'Selection Panel'}</span>
                  {countdown && (
                    <span className={`ad-chip ${countdown.urgent ? 'ad-chip-urgent' : 'ad-chip-time'}`}>
                      {countdown.text}
                    </span>
                  )}
                  <span className="ad-link-status">
                    {meetingUrl ? (
                      <a href={meetingUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb', fontWeight: 600, textDecoration: 'none' }}>
                        Join Meeting &rarr;
                      </a>
                    ) : (
                      'Link pending'
                    )}
                  </span>
                </div>

                <h4>Interview &mdash; {panelName} &mdash; {pos}</h4>
                <p className="ad-role">{pos} &middot; {dept}</p>

                <div className="ad-detail-row">
                  <div className="ad-detail-item">Date: <strong>{formattedDate}</strong></div>
                  <div className="ad-detail-item">Time: <strong>{formattedTime}</strong></div>
                  <div className="ad-detail-item">Panel: <strong>{panelName}</strong></div>
                  {meetingUrl && (
                    <div className="ad-detail-item">
                      Meeting Link: <strong><a href={meetingUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb', textDecoration: 'underline' }}>Open Meeting Room</a></strong>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12, alignItems: 'center' }}>
                  <button className="btn btn-outline btn-sm" onClick={() => downloadFile(`/interviews/${interview.id}/ics`, 'interview.ics').catch((e) => setNotice({ kind: 'err', text: e.message }))}>Add to calendar</button>
                  {(() => {
                    const rsvp = interview.candidates?.[0]?.rsvpStatus;
                    if (rsvp === 'CONFIRMED') return <span style={{ color: '#065f46', fontWeight: 700, fontSize: '.85rem' }}>You confirmed your attendance</span>;
                    if (rsvp === 'DECLINED') return <span style={{ color: '#991b1b', fontWeight: 700, fontSize: '.85rem' }}>You said you cannot attend; HR will be in touch</span>;
                    return (
                      <>
                        <button className="btn btn-primary btn-sm" onClick={() => answerInterview(interview, 'CONFIRMED')}>I will attend</button>
                        <button className="btn btn-outline btn-sm" onClick={() => answerInterview(interview, 'DECLINED')}>I cannot attend</button>
                      </>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ============================================================== */}
      {/* NOTIFICATIONS & STATUS UPDATES */}
      {/* ============================================================== */}
      {notifications.length > 0 && (
        <div className="ad-section" style={{ marginBottom: '24px' }}>
          <div className="ad-notif-card">
            <div className="ad-notif-title">Notifications &amp; status updates</div>
            {notifications.slice(0, 3).map((n) => (
              <div key={n.id || Math.random()} className="ad-notif-item">
                <p>
                  <span>{n.title || 'Notice'}:</span> {n.content || n.message || 'Notification received.'}
                </p>
                {!n.isRead && (
                  <button
                    type="button"
                    className="ad-btn ad-btn-outline ad-btn-sm"
                    onClick={() => handleMarkAsRead(n.id)}
                  >
                    Dismiss
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* APPLICANT APPLICATION FORM - VERTICAL STAGE-BY-STAGE VIEW */}
      {/* ============================================================== */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '48px 0', color: '#64748b' }}>
          <div className="spinner" style={{ margin: '0 auto 12px auto' }}></div>
          <p style={{ fontSize: '14px', fontWeight: 600 }}>Loading your application profile...</p>
        </div>
      ) : applications.length === 0 ? (
        <div style={{ border: '1.5px dashed #e2e8f0', borderRadius: '12px', padding: '48px 24px', textAlign: 'center', backgroundColor: '#ffffff' }}>
          <h3 style={{ margin: '0 0 8px 0', fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>No Applications Found</h3>
          <p style={{ color: '#64748b', fontSize: '0.92rem', marginBottom: '20px' }}>You have not submitted an application yet. Explore current openings to apply.</p>
          <Link to="/teaching" className="ad-btn ad-btn-dark">
            Browse Faculty Openings &rarr;
          </Link>
        </div>
      ) : (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>My Applications ({applications.length})</h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>Open any application to see the complete form and its status tracking.</p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <Link to="/teaching" className="ad-btn ad-btn-dark ad-btn-sm">+ Apply for another post</Link>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '16px' }}>
            {applications.map((app, idx) => {
              const p = parseField(app.personalInfo, {});
              const title = app.job?.position || p.postAppliedFor || `Application #${idx + 1}`;
              const dept = app.job?.department || app.job?.school?.name || p.faculty || 'D Y Patil International University';
              const draft = app.status === APPLICATION_STATUS.DRAFT;
              const when = app.submittedAt || app.createdAt;
              return (
                <div key={app.id || idx} style={{ backgroundColor: '#fff', border: '1.5px solid #e2e8f0', borderRadius: '12px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 800, padding: '3px 9px', borderRadius: '4px', backgroundColor: '#0f172a', color: '#fff', letterSpacing: '0.04em' }}>
                      {app.applicationNumber || 'DRAFT'}
                    </span>
                    <span className={`status-badge ${statusBadgeClass(app.status)}`}>{statusLabel(app.status)}</span>
                  </div>
                  <div>
                    <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>{title}</h3>
                    <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>{dept}</p>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                    {draft ? `Draft saved · Step ${app.currentStep || 1} of 7` : 'Submitted'}
                    {when ? ` · ${new Date(when).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                  </p>
                  <div style={{ marginTop: 'auto', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {draft ? (
                      <button type="button" className="ad-btn ad-btn-dark ad-btn-sm"
                        onClick={() => navigate(`/apply?jobId=${app.jobId}&draftId=${app.id}&step=${app.currentStep || 1}`)}>
                        Continue application &rarr;
                      </button>
                    ) : (
                      <Link to={`/applicant/applications/${app.id}`} className="ad-btn ad-btn-dark ad-btn-sm">
                        View form &amp; track status &rarr;
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// Visual Styles
const stageCardStyle = {
  backgroundColor: '#ffffff',
  border: '1.5px solid #e2e8f0',
  borderRadius: '12px',
  padding: '24px 28px',
  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.02)'
};

const stageHeaderStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  borderBottom: '1px solid #f1f5f9',
  paddingBottom: '14px',
  marginBottom: '20px',
  flexWrap: 'wrap',
  gap: '10px'
};

const stageNumberStyle = {
  width: '28px',
  height: '28px',
  borderRadius: '50%',
  backgroundColor: '#078052',
  color: '#ffffff',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontWeight: 800,
  fontSize: '0.82rem'
};

const stageTitleStyle = {
  margin: '0 0 2px 0',
  fontSize: '1.1rem',
  fontWeight: 800,
  color: '#0f172a'
};

const stageSubtitleStyle = {
  margin: 0,
  fontSize: '0.8rem',
  color: '#64748b',
  fontWeight: 500
};

const stageCompletedPillStyle = {
  backgroundColor: '#ecfdf5',
  color: '#065f46',
  border: '1px solid #a7f3d0',
  fontSize: '0.74rem',
  fontWeight: 700,
  padding: '4px 10px',
  borderRadius: '20px'
};

const fieldsGridStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
  gap: '16px 20px'
};

const fieldItemStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '3px'
};

const fieldLabelStyle = {
  fontSize: '0.75rem',
  fontWeight: 700,
  color: '#64748b',
  textTransform: 'uppercase',
  letterSpacing: '0.04em'
};

const fieldValueStyle = {
  fontSize: '0.9rem',
  fontWeight: 600,
  color: '#0f172a'
};

const thStyle = {
  padding: '10px 14px',
  fontWeight: 700,
  color: '#475569',
  fontSize: '0.8rem'
};

const tdStyle = {
  padding: '10px 14px',
  color: '#334155',
  fontSize: '0.84rem'
};

export default ApplicantDashboard;
