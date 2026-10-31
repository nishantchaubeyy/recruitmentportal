import React from 'react';
import { Link } from 'react-router-dom';

const COLUMNS = [
  { key: 'SUBMITTED', label: 'Submitted', color: '#a855f7' },
  { key: 'UNDER_REVIEW', label: 'Under Review', color: '#3b82f6' },
  { key: 'SHORTLISTED', label: 'Shortlisted', color: '#f59e0b' },
  { key: 'INTERVIEW_SCHEDULED', label: 'Interview', color: '#06b6d4' },
  { key: 'SELECTED', label: 'Selected', color: '#22c55e' },
  { key: 'REJECTED', label: 'Not Selected', color: '#ef4444' }
];

const CARDS_PER_COLUMN = 5;

function timeAgo(date) {
  const mins = Math.max(1, Math.round((Date.now() - new Date(date).getTime()) / 60000));
  if (mins < 60) return `${mins} min`;
  if (mins < 1440) return `${Math.round(mins / 60)} h`;
  return `${Math.round(mins / 1440)} d`;
}

/** Read-only recruitment pipeline: one column per stage, newest candidates first. */
function PipelineBoard({ applications }) {
  const bucket = (key) => applications.filter((a) => (key === 'REJECTED' ? ['REJECTED', 'CLOSED'].includes(a.status) : a.status === key));

  return (
    <div>
      <style>{`
        .pb { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(240px, 1fr); gap: 16px; overflow-x: auto; padding-bottom: 6px; }
        .pb-col { background: #f5f6fa; border-radius: 18px; padding: 12px; min-width: 240px; }
        .pb-col-head { display: flex; justify-content: space-between; align-items: center; padding: 4px 4px 12px; font-weight: 800; font-size: 0.86rem; }
        .pb-count { background: #0f172a; color: #fff; border-radius: 999px; padding: 2px 10px; font-size: 0.72rem; }
        .pb-card { display: block; background: #fff; border-radius: 14px; padding: 12px 14px; margin-bottom: 10px; text-decoration: none; color: inherit; border: 1px solid #eceef5; transition: transform .15s, box-shadow .15s; }
        .pb-card:hover { transform: translateY(-2px); box-shadow: 0 8px 20px rgba(15,23,42,.08); }
        .pb-pos { font-size: 0.88rem; font-weight: 700; color: #0f172a; margin-bottom: 4px; }
        .pb-meta { font-size: 0.76rem; color: #64748b; }
        .pb-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; padding-top: 10px; border-top: 1px solid #f1f2f7; font-size: 0.76rem; }
        .pb-more { display: block; text-align: center; font-size: 0.78rem; font-weight: 700; color: #4f46e5; padding: 6px; text-decoration: none; }
        .pb-empty { text-align: center; font-size: 0.78rem; color: #94a3b8; padding: 22px 0; border: 1.5px dashed #d8dbe7; border-radius: 14px; }
      `}</style>
      <div className="pb">
        {COLUMNS.map((col) => {
          const items = bucket(col.key);
          return (
            <div key={col.key} className="pb-col">
              <div className="pb-col-head">
                <span><span className="ap-dot" style={{ background: col.color }} />{col.label}</span>
                <span className="pb-count">{items.length}</span>
              </div>
              {items.length === 0 && <div className="pb-empty">No candidates</div>}
              {items.slice(0, CARDS_PER_COLUMN).map((app) => {
                const name = app.applicant?.name || `${app.personalInfo?.firstName || ''} ${app.personalInfo?.lastName || ''}`.trim() || 'Candidate';
                return (
                  <Link key={app.id} to={`/admin/applications/${app.id}`} className="pb-card">
                    <div className="pb-pos">{app.job?.position || app.personalInfo?.postAppliedFor || 'Vacancy'}</div>
                    <div className="pb-meta">{app.job?.department || app.personalInfo?.faculty || 'Department'}</div>
                    <div className="pb-foot">
                      <span style={{ fontWeight: 700, color: '#334155' }}>{name}</span>
                      <span style={{ color: '#94a3b8' }}>{timeAgo(app.updatedAt || app.submittedAt || app.createdAt)}</span>
                    </div>
                  </Link>
                );
              })}
              {items.length > CARDS_PER_COLUMN && (
                <Link to={`/admin/applications?status=${col.key}`} className="pb-more">View all {items.length} →</Link>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default PipelineBoard;
