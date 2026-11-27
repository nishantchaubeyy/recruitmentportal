import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';

export const DEFAULT_PIPELINE_STAGES = [
  { key: 'SUBMITTED', label: 'Submitted', color: '#a855f7' },
  { key: 'UNDER_REVIEW', label: 'Under Review', color: '#3b82f6' },
  { key: 'SHORTLISTED', label: 'Shortlisted', color: '#f59e0b' },
  { key: 'INTERVIEW', match: ['INTERVIEW', 'INTERVIEW_SCHEDULED'], label: 'Interview', color: '#06b6d4' },
  { key: 'SELECTED', label: 'Selected', color: '#22c55e' }
];

function formatCount(num) {
  if (typeof num !== 'number') num = Number(num) || 0;
  if (num > 999) return '999+';
  return String(num);
}

function formatDate(val) {
  if (!val) return '—';
  try {
    const d = new Date(val);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return '—';
  }
}

/**
 * Compact Recruitment Pipeline Component
 * 
 * Props:
 * - applications: Array of application objects
 * - stages: Array of stage configs ({ key, label, color, match })
 * - title: Header title (default: "Recruitment pipeline", pass null to hide)
 * - viewAllHref: Target URL for "All applications →" link (default: "/admin/applications")
 */
function PipelineBoard({
  applications = [],
  stages = DEFAULT_PIPELINE_STAGES,
  title = 'Recruitment pipeline',
  viewAllHref = '/admin/applications'
}) {
  const [activeStage, setActiveStage] = useState(null); // null = all

  // Helper to match an application to a stage config
  const matchesStage = (app, stage) => {
    if (!stage) return true;
    if (stage.match && Array.isArray(stage.match)) {
      return stage.match.includes(app.status);
    }
    return app.status === stage.key;
  };

  // Precompute counts for each stage
  const counts = useMemo(() => {
    const map = {};
    stages.forEach((st) => {
      map[st.key] = applications.filter((app) => matchesStage(app, st)).length;
    });
    return map;
  }, [applications, stages]);

  // Filtered applications list (most recent 5)
  const recentApps = useMemo(() => {
    let pool = applications;
    if (activeStage) {
      const stageConfig = stages.find((s) => s.key === activeStage);
      pool = applications.filter((app) => matchesStage(app, stageConfig));
    }
    return [...pool]
      .sort((a, b) => new Date(b.submittedAt || b.createdAt || 0) - new Date(a.submittedAt || a.createdAt || 0))
      .slice(0, 5);
  }, [applications, activeStage, stages]);

  const activeStageConfig = stages.find((s) => s.key === activeStage);

  const handleStageClick = (stageKey) => {
    // Toggle filter: clicking active stage resets to all
    setActiveStage((prev) => (prev === stageKey ? null : stageKey));
  };

  return (
    <section className="pb-container" aria-label="Recruitment pipeline section">
      <style>{`
        .pb-container {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 16px;
          padding: 16px 18px 18px;
          box-sizing: border-box;
          color: #0f172a;
          font-family: inherit;
        }

        .pb-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 12px;
          gap: 12px;
        }

        .pb-title {
          margin: 0;
          font-size: 1.02rem;
          font-weight: 800;
          color: #0f172a;
          letter-spacing: -0.01em;
        }

        .pb-view-all {
          font-size: 0.82rem;
          font-weight: 700;
          color: #4f46e5;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          transition: color 0.15s ease;
        }

        .pb-view-all:hover {
          color: #3730a3;
          text-decoration: underline;
        }

        /* 5-stage compact chips/cards row */
        .pb-stages {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 8px;
          margin-bottom: 14px;
        }

        @media (max-width: 960px) {
          .pb-stages {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }

        @media (max-width: 560px) {
          .pb-stages {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        .pb-chip {
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
          border-radius: 10px;
          padding: 9px 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          cursor: pointer;
          transition: all 0.15s ease;
          user-select: none;
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
          min-width: 0;
        }

        .pb-chip:hover {
          border-color: #cbd5e1;
          transform: translateY(-1px);
        }

        .pb-chip.active {
          border-color: #0f172a;
          background: #ffffff;
          box-shadow: 0 0 0 1.5px #0f172a, 0 2px 6px rgba(15, 23, 42, 0.08);
        }

        .pb-chip-left {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }

        .pb-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          flex-shrink: 0;
          display: inline-block;
        }

        .pb-stage-name {
          font-size: 0.82rem;
          font-weight: 700;
          color: #334155;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .pb-chip.active .pb-stage-name {
          color: #0f172a;
          font-weight: 800;
        }

        .pb-badge {
          background: #0f172a;
          color: #ffffff;
          border-radius: 999px;
          padding: 1px 7px;
          font-size: 0.72rem;
          font-weight: 800;
          line-height: 1.35;
          flex-shrink: 0;
        }

        /* Recent Applications Table / List */
        .pb-list-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          overflow: hidden;
        }

        .pb-list-bar {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 9px 14px;
          background: #f1f5f9;
          border-bottom: 1px solid #e2e8f0;
          font-size: 0.76rem;
          font-weight: 700;
          color: #475569;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }

        .pb-clear-filter {
          background: none;
          border: none;
          color: #4f46e5;
          cursor: pointer;
          font-size: 0.74rem;
          font-weight: 700;
          padding: 0;
          text-transform: none;
          letter-spacing: normal;
        }

        .pb-clear-filter:hover {
          text-decoration: underline;
        }

        .pb-scroll-wrap {
          max-height: 290px;
          overflow-y: auto;
        }

        .pb-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.84rem;
        }

        .pb-table th {
          text-align: left;
          padding: 8px 14px;
          font-size: 0.72rem;
          font-weight: 700;
          color: #64748b;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          border-bottom: 1px solid #f1f5f9;
          background: #fafbfd;
        }

        .pb-row {
          border-bottom: 1px solid #f1f5f9;
          transition: background 0.12s ease;
        }

        .pb-row:last-child {
          border-bottom: none;
        }

        .pb-row:hover {
          background: #f8fafc;
        }

        .pb-cell {
          padding: 10px 14px;
          vertical-align: middle;
        }

        .pb-candidate-link {
          color: #0f172a;
          text-decoration: none;
          font-weight: 700;
          display: block;
          max-width: 220px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .pb-candidate-link:hover {
          color: #4f46e5;
        }

        .pb-role {
          color: #475569;
          max-width: 280px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: 0.82rem;
        }

        .pb-tag {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 3px 9px;
          border-radius: 999px;
          font-size: 0.73rem;
          font-weight: 700;
          white-space: nowrap;
        }

        .pb-date {
          color: #64748b;
          font-size: 0.78rem;
          white-space: nowrap;
        }

        .pb-empty {
          padding: 24px 16px;
          text-align: center;
          color: #94a3b8;
          font-size: 0.84rem;
          font-weight: 600;
        }

        .pb-foot {
          padding: 9px 14px;
          background: #fafbfd;
          border-top: 1px solid #f1f5f9;
          display: flex;
          justify-content: flex-end;
          align-items: center;
        }
      `}</style>

      {/* Section Header */}
      {title && (
        <div className="pb-head">
          <h3 className="pb-title">{title}</h3>
          <Link to={viewAllHref} className="pb-view-all">
            All applications →
          </Link>
        </div>
      )}

      {/* 5-Stage Compact Summary Bar */}
      <div className="pb-stages" role="group" aria-label="Pipeline stage summary filters">
        {stages.map((stage) => {
          const isActive = activeStage === stage.key;
          const count = counts[stage.key] || 0;
          return (
            <button
              type="button"
              key={stage.key}
              onClick={() => handleStageClick(stage.key)}
              className={`pb-chip${isActive ? ' active' : ''}`}
              title={`Click to filter by ${stage.label}`}
              aria-pressed={isActive}
            >
              <div className="pb-chip-left">
                <span className="pb-dot" style={{ backgroundColor: stage.color }} />
                <span className="pb-stage-name">{stage.label}</span>
              </div>
              <span className="pb-badge">{formatCount(count)}</span>
            </button>
          );
        })}
      </div>

      {/* Compact Candidate List */}
      <div className="pb-list-card">
        <div className="pb-list-bar">
          <span>
            {activeStageConfig ? (
              <>
                Recent Applications · <span style={{ color: activeStageConfig.color }}>●</span> {activeStageConfig.label} ({counts[activeStageConfig.key] || 0})
              </>
            ) : (
              'Recent Applications (Latest 5)'
            )}
          </span>
          {activeStage && (
            <button
              type="button"
              onClick={() => setActiveStage(null)}
              className="pb-clear-filter"
            >
              Show all stages
            </button>
          )}
        </div>

        <div className="pb-scroll-wrap">
          {recentApps.length === 0 ? (
            <div className="pb-empty">
              {activeStageConfig ? `No applications in ${activeStageConfig.label} stage.` : 'No applications yet.'}
            </div>
          ) : (
            <table className="pb-table">
              <thead>
                <tr>
                  <th>Candidate</th>
                  <th>Role Applied For</th>
                  <th>Current Stage</th>
                  <th style={{ textAlign: 'right' }}>Date</th>
                </tr>
              </thead>
              <tbody>
                {recentApps.map((app) => {
                  const name =
                    app.applicant?.name ||
                    (app.personalInfo?.firstName
                      ? `${app.personalInfo.firstName} ${app.personalInfo.lastName || ''}`.trim()
                      : null) ||
                    'Candidate';

                  const role =
                    app.job?.position ||
                    app.personalInfo?.postAppliedFor ||
                    app.department ||
                    'Position';

                  // Find matching stage config for tag color & label
                  const matchingStage =
                    stages.find((s) => matchesStage(app, s)) || {
                      label: app.status || 'Submitted',
                      color: '#64748b'
                    };

                  const dateStr = formatDate(app.submittedAt || app.createdAt);

                  return (
                    <tr key={app.id} className="pb-row">
                      <td className="pb-cell">
                        <Link to={`/admin/applications/${app.id}`} className="pb-candidate-link" title={name}>
                          {name}
                        </Link>
                      </td>
                      <td className="pb-cell">
                        <div className="pb-role" title={role}>
                          {role}
                        </div>
                      </td>
                      <td className="pb-cell">
                        <span
                          className="pb-tag"
                          style={{
                            backgroundColor: `${matchingStage.color}15`,
                            color: matchingStage.color,
                            border: `1px solid ${matchingStage.color}35`
                          }}
                        >
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: '50%',
                              backgroundColor: matchingStage.color
                            }}
                          />
                          {matchingStage.label}
                        </span>
                      </td>
                      <td className="pb-cell" style={{ textAlign: 'right' }}>
                        <span className="pb-date">{dateStr}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="pb-foot">
          <Link
            to={activeStage ? `/admin/applications?status=${activeStage}` : viewAllHref}
            className="pb-view-all"
          >
            {activeStageConfig
              ? `View all ${activeStageConfig.label} applications →`
              : 'View all applications →'}
          </Link>
        </div>
      </div>
    </section>
  );
}

export default PipelineBoard;
