import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest, getMediaUrl } from '../utils/api';
import AdCarousel from '../components/AdCarousel';
import { buildAdvertisementSlides } from '../utils/advertisementSlides';

/* ─── STYLES ─────────────────────────────────────────────────── */
const s = {
  page: { backgroundColor: '#ffffff', minHeight: '100vh' }
};

function Home() {
  const navigate = useNavigate();
  const [vacancies, setVacancies] = useState([]);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [resumeChoiceOpen, setResumeChoiceOpen] = useState(false);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState({
    TEACHING: false,
    NON_TEACHING: false
  });

  // Modal States
  const [selectedJobModal, setSelectedJobModal] = useState(null);
  const [activePosterUrl, setActivePosterUrl] = useState(null);

  useEffect(() => {
    fetchVacancies();
  }, []);

  const fetchVacancies = async () => {
    setLoading(true);
    try {
      const [vacData, schoolData] = await Promise.all([
        apiRequest('/public/vacancies').catch(() => []),
        apiRequest('/public/schools').catch(() => [])
      ]);
      setVacancies(Array.isArray(vacData) ? vacData : []);
      setSchools(Array.isArray(schoolData) ? schoolData : []);
    } catch (err) {
      console.error('Error fetching vacancies:', err);
    } finally {
      setLoading(false);
    }
  };

  // Helper to resolve poster url for a job from job or school
  const findPosterForJob = (job, schoolsList = []) => {
    if (!job) return null;
    if (job.posterUrl) return job.posterUrl;
    if (job.school && (job.school.posterUrl || job.school.recruitmentPosterUrl)) {
      return job.school.posterUrl || job.school.recruitmentPosterUrl;
    }
    
    // Match with schools list by ID or name
    if (schoolsList && schoolsList.length > 0) {
      const matched = schoolsList.find(s => {
        if (job.schoolId && s.id === job.schoolId) return true;
        if (job.school && job.school.id && s.id === job.school.id) return true;
        
        const dept = (job.department || (job.school && job.school.name) || '').toLowerCase().trim();
        const sName = (s.name || '').toLowerCase().trim();
        const sCode = (s.code || '').toLowerCase().trim();
        if (!dept || (!sName && !sCode)) return false;
        
        return dept === sName || dept.includes(sName) || sName.includes(dept) || (sCode && dept.includes(sCode));
      });

      if (matched && (matched.posterUrl || matched.recruitmentPosterUrl)) {
        return matched.posterUrl || matched.recruitmentPosterUrl;
      }
    }
    return null;
  };

  // Derive unique departments/schools for filter dropdown
  const departmentsList = Array.from(
    new Set(
      vacancies
        .map(v => v.department || (v.school && v.school.name))
        .filter(Boolean)
    )
  );

  // Category of a vacancy: Teaching / Non-Teaching, or the admin-defined label of a custom vacancy.
  const categoryKey = (v) => {
    const t = (v.type || '').toUpperCase();
    if (t === 'CUSTOM') return `CUSTOM:${v.customLabel || v.customCategory || 'Other'}`;
    return t;
  };
  const categoryLabel = (key) => (key === 'TEACHING' ? 'Teaching' : key === 'NON_TEACHING' ? 'Non-Teaching' : key.replace(/^CUSTOM:/, ''));
  const categoryKeys = Array.from(new Set(vacancies.map(categoryKey).filter(Boolean)));

  // Filtered vacancies logic
  const filteredVacancies = vacancies.filter(v => {
    const title = (v.position || v.title || '').toLowerCase();
    const dept = (v.department || (v.school && v.school.name) || '').toLowerCase();
    const type = (v.type || '').toUpperCase();
    const query = searchQuery.toLowerCase().trim();

    const matchesQuery = !query || title.includes(query) || dept.includes(query);
    const matchesDept = !selectedDept || (v.department || (v.school && v.school.name)) === selectedDept;
    const matchesCategorySelect = !selectedCategory || categoryKey(v) === selectedCategory;

    return matchesQuery && matchesDept && matchesCategorySelect;
  });

  const teachingCount = vacancies.filter((v) => (v.type || '').toUpperCase() === 'TEACHING').length;
  const nonTeachingCount = vacancies.filter((v) => (v.type || '').toUpperCase() === 'NON_TEACHING').length;
  const slides = buildAdvertisementSlides(vacancies, schools);
  const setCategory = (key) => setSelectedCategory(key);

  const toggleCategoryCheckbox = (catKey) => {
    setActiveCategoryFilter(prev => ({
      ...prev,
      [catKey]: !prev[catKey]
    }));
  };

  const clearAllFilters = () => {
    setSearchQuery('');
    setSelectedDept('');
    setSelectedCategory('');
  };

  return (
    <div style={s.page} className="hm">
      {/* ─── Page Custom CSS ─── */}
      <style>{`
        /* ── OPEN POSITIONS SEARCH & FILTERS SECTION ── */
        #open-positions,
        .open-positions,
        .open-positions-section {
          max-width: 1200px;
          margin: 0 auto 80px;
          padding: 20px 24px 0;
          padding-top: 20px;
          border-top: none;
          position: relative;
        }

        .section-header-row {
          display: flex;
          align-items: baseline;
          gap: 12px;
          margin-bottom: 16px;
          border-bottom: none;
          padding-bottom: 0;
        }

        #open-positions h2,
        .open-positions h2,
        .open-positions-title,
        .section-title {
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
          font-size: 2.2rem;
          font-weight: 800;
          color: #000000;
          text-transform: uppercase;
          margin: 0 0 16px;
          padding-bottom: 0;
          border-bottom: none;
          letter-spacing: -0.01em;
        }
        .open-positions-title::after,
        .section-title::after { display: none; }

        .result-count-text {
          font-size: 1rem;
          font-weight: 700;
          color: #374151;
          margin: 0;
        }

        .search-bar-container {
          background: #f8fafc;
          border: 1.5px solid #e2e8f0;
          border-radius: 12px;
          padding: 20px;
          box-shadow: 0 4px 16px rgba(15, 23, 42, 0.04);
          margin-bottom: 28px;
        }

        .search-grid {
          display: grid;
          grid-template-columns: 2fr 1fr 1fr auto;
          gap: 12px;
          align-items: center;
        }

        @media (max-width: 900px) {
          .search-grid {
            grid-template-columns: 1fr;
          }
        }

        .search-input-field, .search-select-field {
          width: 100%;
          padding: 11px 14px;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          font-size: 0.92rem;
          color: #1e293b;
          background-color: #ffffff;
          font-family: inherit;
          outline: none;
          transition: border-color 0.2s ease;
        }

        .search-input-field:focus, .search-select-field:focus {
          border-color: #078052;
        }

        .btn-search-submit {
          background-color: #078052;
          color: #FFFFFF;
          font-weight: 700;
          font-size: 0.92rem;
          padding: 11px 24px;
          border: none;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.2s ease;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
        }

        .btn-search-submit:hover {
          background-color: #153D30;
          color: #FF8A00; font-weight: 800;
        }

        .filter-checkbox-row {
          display: flex;
          align-items: center;
          gap: 20px;
          margin-top: 14px;
          padding-top: 12px;
          border-top: 1px solid #e2e8f0;
          flex-wrap: wrap;
        }

        .filter-checkbox-label {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          font-size: 0.88rem;
          font-weight: 600;
          color: #475569;
          cursor: pointer;
          user-select: none;
        }

        .filter-checkbox-label input[type="checkbox"] {
          accent-color: #078052;
          width: 16px;
          height: 16px;
          cursor: pointer;
        }

        .btn-clear-filters {
          background: none;
          border: none;
          color: #078052;
          font-size: 0.85rem;
          font-weight: 700;
          cursor: pointer;
          text-decoration: underline;
          margin-left: auto;
        }

        .btn-clear-filters:hover {
          color: #153D30;
        }

        /* ── ELONGATED FULL-WIDTH RECTANGULAR VACANCY BOXES ── */
        .vacancy-list-container {
          display: flex;
          flex-direction: column;
          gap: 16px;
          width: 100%;
        }

        .job-card-elongated {
          background: #ffffff;
          border: 2px solid #078052;
          border-radius: 12px;
          padding: 22px 28px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 20px;
          width: 100%;
          box-shadow: 0 4px 14px rgba(8,128,82, 0.06);
          transition: transform 0.2s ease, box-shadow 0.2s ease;
          box-sizing: border-box;
        }

        .job-card-elongated:hover {
          transform: translateY(-3px);
          box-shadow: 0 12px 28px rgba(8,128,82, 0.14);
        }

        @media (max-width: 768px) {
          .job-card-elongated {
            flex-direction: column;
            align-items: flex-start;
            padding: 20px;
          }
        }

        .job-info-left {
          flex: 1;
        }

        .job-title-elongated {
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
          font-size: 1.35rem;
          font-weight: 800;
          color: #078052;
          line-height: 1.25;
          margin: 0 0 6px 0;
        }

        .job-meta-line {
          font-size: 0.90rem;
          color: #475569;
          font-weight: 500;
          margin-bottom: 12px;
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .job-tags-row {
          display: flex;
          gap: 8px;
          align-items: center;
          flex-wrap: wrap;
        }

        .job-tag-pill {
          font-size: 0.78rem;
          font-weight: 700;
          padding: 4px 12px;
          border-radius: 20px;
          background-color: #f1f5f9;
          color: #334155;
          border: 1px solid #cbd5e1;
        }

        .job-tag-pill.type-pill {
          background-color: #078052;
          color: #FFFFFF;
          border: none;
        }

        .job-actions-right {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-shrink: 0;
        }

        @media (max-width: 768px) {
          .job-actions-right {
            width: 100%;
            justify-content: flex-start;
            flex-wrap: wrap;
            gap: 10px;
            margin-top: 14px;
            padding-top: 14px;
            border-top: 1px solid #f1f5f9;
          }
          .btn-elongated-advertisement,
          .btn-elongated-details {
            flex: 1;
            min-width: 0;
            justify-content: center;
            text-align: center;
          }
        }

        .btn-elongated-advertisement {
          background-color: #ffffff;
          color: #078052;
          border: 1.5px solid #078052;
          font-weight: 700;
          font-size: 0.88rem;
          padding: 9px 16px;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.2s ease;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }

        .btn-elongated-advertisement:hover {
          background-color: #078052;
          color: #FF8A00;
        }

        .btn-elongated-details {
          background-color: #078052;
          color: #FFFFFF;
          font-weight: 700;
          font-size: 0.88rem;
          padding: 10px 20px;
          border-radius: 8px;
          border: none;
          cursor: pointer;
          transition: all 0.2s ease;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }

        .btn-elongated-details:hover {
          background-color: #153D30;
          color: #FF8A00;
        }

        .btn-elongated-apply {
          background-color: #078052;
          color: #FF8A00;
          font-weight: 800;
          font-size: 0.88rem;
          padding: 10px 20px;
          border-radius: 8px;
          border: none;
          cursor: pointer;
          transition: all 0.2s ease;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
          box-shadow: 0 2px 8px rgba(8,128,82, 0.25);
        }

        .btn-elongated-apply:hover {
          background-color: #153D30;
          color: #ffffff;
        }

        .empty-jobs-container {
          text-align: center;
          padding: 60px 24px;
          background-color: #f8fafc;
          border: 1.5px dashed #cbd5e1;
          border-radius: 12px;
          color: #64748b;
          font-size: 1.05rem;
          font-weight: 600;
        }

        /* ── MODALS POP-UP STYLING ── */
        .portal-modal-overlay {
          position: fixed;
          inset: 0;
          background-color: rgba(15, 23, 42, 0.7);
          backdrop-filter: blur(4px);
          z-index: 2000;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          overflow-y: auto;
        }

        .portal-modal-card {
          background-color: #ffffff;
          border: 2px solid #078052;
          border-radius: 14px;
          max-width: 720px;
          width: 100%;
          max-height: 90vh;
          overflow-y: auto;
          box-shadow: 0 20px 50px rgba(0, 0, 0, 0.3);
          position: relative;
          padding: 32px;
        }

        .poster-modal-card {
          background-color: #ffffff;
          border: 2px solid #078052;
          border-radius: 14px;
          max-width: 90vw;
          width: fit-content;
          max-height: 92vh;
          box-shadow: 0 25px 60px rgba(0, 0, 0, 0.35);
          position: relative;
          padding: 20px 24px;
          display: flex;
          flex-direction: column;
          align-items: center;
          margin: auto;
          box-sizing: border-box;
          overflow: hidden;
        }

        .portal-modal-close-btn {
          position: absolute;
          top: 16px;
          right: 20px;
          background: #f1f5f9;
          border: none;
          border-radius: 50%;
          width: 36px;
          height: 36px;
          font-size: 1.2rem;
          font-weight: 700;
          color: #475569;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.2s ease;
          z-index: 10;
        }

        .portal-modal-close-btn:hover {
          background: #078052;
          color: #FFFFFF;
        }

        .modal-eyebrow {
          font-size: 0.75rem;
          font-weight: 800;
          letter-spacing: 1.5px;
          color: #078052;
          text-transform: uppercase;
          margin-bottom: 6px;
        }

        .modal-job-title {
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
          font-size: 1.75rem;
          font-weight: 800;
          color: #078052;
          margin: 0 0 8px 0;
          line-height: 1.2;
        }

        .modal-job-dept {
          font-size: 0.95rem;
          font-weight: 600;
          color: #334155;
          margin-bottom: 20px;
        }

        .modal-meta-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
          gap: 12px;
          background: #f8fafc;
          padding: 14px 18px;
          border-radius: 8px;
          border: 1px solid #e2e8f0;
          margin-bottom: 24px;
        }

        .modal-meta-item span {
          display: block;
          font-size: 0.72rem;
          color: #64748b;
          text-transform: uppercase;
          font-weight: 700;
        }

        .modal-meta-item strong {
          font-size: 0.88rem;
          color: #1e293b;
        }

        .modal-section-block {
          margin-bottom: 20px;
        }

        .modal-section-block h4 {
          font-size: 0.85rem;
          font-weight: 800;
          text-transform: uppercase;
          color: #078052;
          letter-spacing: 0.5px;
          margin: 0 0 8px 0;
          border-bottom: 1px solid #e2e8f0;
          padding-bottom: 4px;
        }

        .modal-section-block p {
          font-size: 0.92rem;
          color: #334155;
          line-height: 1.6;
          margin: 0;
          white-space: pre-line;
        }

        .modal-action-footer {
          margin-top: 28px;
          padding-top: 20px;
          border-top: 2px solid #f1f5f9;
          display: flex;
          justify-content: flex-end;
          gap: 12px;
        }

        .btn-modal-apply-now {
          background-color: #078052;
          color: #FFFFFF;
          font-weight: 800;
          font-size: 0.95rem;
          padding: 12px 28px;
          border-radius: 6px;
          border: none;
          cursor: pointer;
          transition: all 0.2s ease;
        }

        .btn-modal-apply-now:hover {
          background-color: #153D30;
          color: #FF8A00; font-weight: 800;
        }

        /* ─── CAREERS APPLICATION CATEGORY SELECTOR SECTION ─── */
        .careers-section,
        .careers-category-section {
          width: 100%;
          background-color: #ffffff;
          border-bottom: 1px solid #f3f4f6;
          padding: 24px 20px 20px;
          position: relative;
          overflow: hidden;
        }

        @media (min-width: 768px) {
          .careers-section,
          .careers-category-section {
            padding: 24px 20px 20px;
          }
        }

        .careers-category-wrapper {
          max-width: 1200px;
          margin: 0 auto;
          padding: 0 24px;
          position: relative;
          z-index: 1;
        }

        .careers-header-row {
          margin-bottom: 14px;
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          border-bottom: none;
          padding-bottom: 0;
          gap: 16px;
        }

        .careers-title {
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
          font-size: 40px;
          font-weight: 800;
          color: #000000;
          letter-spacing: -0.02em;
          margin: 0 0 14px;
          padding-bottom: 0;
          border-bottom: none;
          line-height: 1;
        }
        .careers-title::after { display: none; }

        .careers-header-logo {
          height: 44px;
          max-height: 52px;
          object-fit: contain;
          display: block;
        }

        .careers-card,
        .careers-card-box {
          width: 100%;
          max-width: 900px;
          margin: 0 auto;
          background-color: #ffffff;
          border: 1px solid #e2e4e8;
          border-radius: 8px;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.03);
          padding: 22px 30px;
        }

        @media (min-width: 768px) {
          .careers-card,
          .careers-card-box {
            padding: 22px 30px;
          }
        }

        .careers-text,
        .careers-instruction-text {
          text-align: center;
          color: #374151;
          font-size: 17px;
          font-weight: 500;
          line-height: 1.6;
          max-width: 800px;
          margin: 0 0 18px;
        }

        .careers-grid,
        .careers-buttons-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 20px;
          max-width: 820px;
          margin: 0 auto;
        }

        @media (min-width: 640px) {
          .careers-grid,
          .careers-buttons-grid {
            grid-template-columns: repeat(2, 1fr);
            gap: 20px;
          }
        }

        .careers-btn,
        .portal-btn {
          background-color: #078052;
          color: #ffffff;
          border: 2px solid #078052;
          transition: all 0.3s ease;
          letter-spacing: 0.075em;
          display: block;
          width: 100%;
          padding: 14px 20px;
          text-align: center;
          font-weight: 700;
          font-size: 15px;
          text-transform: uppercase;
          border-radius: 4px;
          cursor: pointer;
          user-select: none;
          text-decoration: none;
          box-sizing: border-box;
        }

        .portal-btn:hover {
          background-color: #ffffff;
          color: #078052;
          border-color: #078052;
          box-shadow: 0 4px 14px rgba(8,128,82, 0.25);
        }

        .portal-btn:active {
          transform: translateY(1px);
        }

        .careers-note,
        .careers-subtle-note {
          margin: 16px 0 0;
          text-align: center;
          font-size: 13px;
          color: #9ca3af;
        }
        /* ── NEW HOME LAYOUT ── */
        .nt-bar { display: flex; align-items: stretch; margin: 0 clamp(12px, 2.4vw, 44px) 12px; max-width: 1680px; margin-left: auto; margin-right: auto; width: calc(100% - 2 * clamp(12px, 2.4vw, 44px)); background: #E5EEE9; border: 1px solid #cfe6da; border-radius: 10px; overflow: hidden; }
        .nt-label { flex: 0 0 auto; display: flex; align-items: center; padding: 0 16px; background: #E78619; color: #fff; font-weight: 800; font-size: .8rem; letter-spacing: .1em; text-transform: uppercase; white-space: nowrap; }
        .nt-track { position: relative; flex: 1; min-width: 0; min-height: 44px; overflow: hidden; }
        .nt-run { display: flex; width: max-content; animation: ntscroll linear infinite; }
        .nt-run.is-single { position: absolute; top: 50%; left: 100%; animation: ntsingle 16s linear -4s infinite; will-change: left, transform; }
        .nt-track:hover .nt-run { animation-play-state: paused; }
        .nt-set { display: flex; align-items: center; flex-shrink: 0; }
        .nt-item { display: inline-flex; align-items: center; gap: 12px; padding: 10px 0 10px 22px; white-space: nowrap; font-size: .92rem; color: #153D30; }
        .nt-item b { font-weight: 800; }
        .nt-dept { color: #64748B; font-size: .84rem; }
        .nt-sep { width: 6px; height: 6px; border-radius: 50%; background: #08A064; margin-left: 12px; }
        .nt-btn { font: inherit; font-size: .78rem; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; color: #fff; background: #08A064; border: 0; border-radius: 999px; padding: 5px 14px; cursor: pointer; animation: ntflash 1s steps(1) infinite; }
        .nt-btn:hover { animation: none; background: #078052; }
        .nt-btn:focus-visible { outline: 3px solid #0593D9; outline-offset: 2px; }
        @keyframes ntscroll { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        @keyframes ntsingle { from { left: 100%; transform: translate(0, -50%); } to { left: 0; transform: translate(-100%, -50%); } }
        @keyframes ntflash { 0%, 100% { background: #08A064; } 50% { background: #E78619; } }
        .cr-banner { background-size: cover; background-position: center; padding: 34px 0 30px; color: #fff; }
        .cr-banner h1 { margin: 0 0 14px; font-size: clamp(1.6rem, 3.2vw, 2.4rem); font-weight: 800; color: #fff; text-transform: none; letter-spacing: 0; }
        .cr-crumb { font-size: .95rem; color: rgba(255,255,255,.9); }
        .cr-table-wrap { overflow-x: auto; border: 1px solid #E2EAE5; border-radius: 8px; background: #fff; box-shadow: 0 4px 18px rgba(21,61,48,.06); }
        .cr-table { width: 100%; border-collapse: collapse; font-size: .95rem; color: #263238; }
        .cr-table th { background: #153D30 !important; color: #fff !important; text-align: left; padding: 14px 16px !important; font-weight: 700; white-space: nowrap; border: 0; }
        .cr-table td { padding: 14px 16px; vertical-align: top; border-bottom: 1px solid #e5e7eb; background: #fff; }
        .cr-table tbody tr:nth-child(even) td { background: #F5F8F6; }
        .cr-table tbody tr:hover td { background: #E5EEE9; }
        .cr-title { font-weight: 700; color: #153D30; font-size: 1rem; }
        .cr-sub { font-size: .82rem; color: #64748B; margin: 3px 0 4px; }
        .cr-link { display: block; background: none; border: 0; padding: 2px 0; margin: 0; font: inherit; font-size: .95rem; text-transform: none; letter-spacing: 0; font-weight: 500; color: #057CB8; cursor: pointer; text-align: left; }
        .cr-link:hover { text-decoration: underline; color: #078052; }
        .cr-link:focus-visible, .btn-search-submit:focus-visible, .hm-chip:focus-visible { outline: 3px solid #0593D9; outline-offset: 2px; }
        .cr-link.cr-apply { display: inline-block; white-space: nowrap; background: #08A064; color: #fff; padding: 6px 14px; border-radius: 6px; font-weight: 700; margin-bottom: 6px; transition: background .15s; }
        .cr-link.cr-apply:hover { background: #078052; color: #fff; text-decoration: none; }
        @media (max-width: 900px) {
          .cr-table-wrap { overflow: visible; border: 0; background: transparent; box-shadow: none; }
          .cr-table, .cr-table tbody { display: block; width: 100%; }
          .cr-table thead { display: none; }
          .cr-table tbody { display: grid; gap: 12px; }
          .cr-table tr { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; padding: 16px; background: #fff; border: 1px solid #dfe3e1; border-radius: 16px; box-shadow: 0 12px 30px rgba(21,61,48,.12); }
          .cr-table td { display: block; min-width: 0; padding: 0; border: 0; background: transparent; font-size: .82rem; }
          .cr-table tbody tr:nth-child(even) td { background: transparent; }
          .cr-table td:nth-child(1) { display: none; }
          .cr-table td:nth-child(2)::before { content: 'Vacancy'; }
          .cr-table td:nth-child(4)::before { content: 'Category'; }
          .cr-table td:nth-child(5)::before { content: 'Last date'; }
          .cr-table td:nth-child(2)::before, .cr-table td:nth-child(4)::before, .cr-table td:nth-child(5)::before { display: block; margin-bottom: 3px; color: #64748B; font-size: .66rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
          .cr-table td:nth-child(3), .cr-table td:nth-child(6) { grid-column: 1 / -1; }
          .cr-title { font-size: 1rem; }
          .cr-sub { line-height: 1.5; }
          .cr-table td:nth-child(6) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; gap: 8px; }
          .cr-table td:nth-child(6) .cr-link { display: inline-flex; min-width: 0; min-height: 44px; align-items: center; justify-content: center; margin: 0; padding: 8px 10px; text-align: center; line-height: 1.25; }
          .cr-link.cr-apply { width: 100%; white-space: normal; }
        }
        .hm-wrap { max-width: 1680px; margin: 0 auto; padding: 0 clamp(14px, 2.4vw, 44px); }
        .hm-ads { padding-top: 18px; }
        .hm-hero { padding-top: 24px; padding-bottom: 4px; }
        .hm-eyebrow { display: inline-flex; align-items: center; gap: 8px; font-size: .72rem; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; color: #078052; background: #eef6f1; border: 1px solid #f5d0d7; padding: 6px 14px; border-radius: 999px; }
        .hm-eyebrow i { width: 7px; height: 7px; border-radius: 50%; background: #E78619; box-shadow: 0 0 0 3px rgba(231,134,25,.3); }
        .hm-title { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; font-size: clamp(1.7rem, 3.5vw, 3.2rem); line-height: 1.12; font-weight: 800; color: #1c1917; margin: 0 0 10px; max-width: none; text-transform: none; letter-spacing: -.01em; }
        .hm-title span { color: #078052; }
        .hm-lead { color: #57534e; font-size: 1.05rem; line-height: 1.6; max-width: 900px; margin: 0 0 20px; }
        .hm-cats { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
        .hm-cat { text-align: left; text-transform: none; letter-spacing: normal; font: inherit; cursor: pointer; position: relative; overflow: hidden; border-radius: 20px; padding: 24px 26px 20px; border: 1px solid #ece7e4; background: #fff; box-shadow: 0 6px 24px rgba(28,25,23,.06); transition: transform .2s, box-shadow .2s, border-color .2s; display: flex; flex-direction: column; gap: 6px; }
        .hm-cat::before { display: none; }
        .hm-cat:hover { transform: translateY(-3px); box-shadow: 0 16px 40px rgba(8,128,82,.16); border-color: #cfe6da; }
        .hm-cat-tag { text-transform: uppercase; font-size: .7rem; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #078052; }
        .hm-cat-b .hm-cat-tag { color: #b35f00; }
        .hm-cat strong { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; font-size: 1.5rem; color: #1c1917; }
        .hm-cat p { margin: 0; color: #57534e; font-size: .95rem; line-height: 1.55; }
        .hm-cat-foot { margin-top: 12px; padding-top: 12px; border-top: 1px dashed #e7e5e4; display: flex; align-items: center; gap: 8px; font-size: .85rem; color: #57534e; }
        .hm-cat-foot b { font-size: 1.25rem; color: #078052; }
        .hm-cat-foot em { text-transform: none; margin-left: auto; font-style: normal; font-weight: 800; color: #078052; }
        .hm-grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 24px; align-items: start; margin-top: 8px; }
        .hm-grid #open-positions { max-width: none !important; margin: 0 !important; padding: 0 !important; }
        .hm-grid #open-positions h2.section-title { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; font-size: clamp(1.4rem, 3vw, 1.9rem); text-transform: none; letter-spacing: 0; }
        .hm-grid .search-bar-container { border-radius: 16px; background: #fff; box-shadow: 0 6px 24px rgba(28,25,23,.06); border: 1px solid #ece7e4; }
        .hm-chip { font: inherit; font-size: .82rem; font-weight: 700; padding: 6px 14px; border-radius: 999px; border: 1px solid #d6d3d1; background: #fff; color: #44403c; cursor: pointer; transition: all .15s; }
        .hm-chip:hover { border-color: #078052; color: #078052; }
        .hm-chip.on { background: #078052; border-color: #078052; color: #fff; }
        .hm-grid .job-card-elongated { border-radius: 16px; border: 1px solid #ece7e4; box-shadow: 0 4px 18px rgba(28,25,23,.05); transition: transform .18s, box-shadow .18s; }
        .hm-grid .job-card-elongated:hover { transform: translateY(-2px); box-shadow: 0 12px 32px rgba(8,128,82,.12); }
        .hm-grid .job-title-elongated { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; }
        .hm-side { display: flex; flex-direction: column; gap: 16px; position: sticky; top: 84px; }
        .hm-card { background: #fff; border: 1px solid #ece7e4; border-radius: 18px; padding: 18px 20px; box-shadow: 0 6px 24px rgba(28,25,23,.05); }
        .hm-card h3 { margin: 0 0 8px; font-size: 1rem; color: #1c1917; }
        .hm-card p { margin: 0 0 10px; color: #57534e; font-size: .88rem; line-height: 1.55; }
        .hm-card a { color: #078052; font-weight: 700; text-decoration: none; font-size: .88rem; }
        .hm-card a.hm-mail { display: inline-block; background: #eef6f1; padding: 8px 12px; border-radius: 10px; }
        .hm-card ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
        .hm-card li button { font: inherit; background: none; border: 0; padding: 6px 0; color: #078052; font-weight: 700; font-size: .88rem; cursor: pointer; text-align: left; }
        .hm-card li button:hover { text-decoration: underline; }
        .hm-resume-toggle { width: 100%; min-height: 44px; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; border: 0; border-radius: 11px; background: #078052; color: #fff; font: inherit; font-size: .86rem; font-weight: 800; cursor: pointer; }
        .hm-resume-toggle:hover { background: #056f47; }
        .hm-resume-toggle svg { flex: 0 0 auto; transition: transform .18s; }
        .hm-resume-toggle[aria-expanded="true"] svg { transform: rotate(180deg); }
        .hm-resume-options { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
        .hm-resume-options button { min-width: 0; min-height: 42px; padding: 8px 10px; border: 1px solid #cfe6da; border-radius: 10px; background: #f5f8f6; color: #153D30; font: inherit; font-size: .76rem; font-weight: 800; cursor: pointer; }
        .hm-resume-options button:hover { border-color: #078052; color: #078052; background: #fff; }
        .hm-card-dark { background: linear-gradient(160deg, #078052, #153D30); border: 0; }
        .hm-card-dark h3 { color: #fff; }
        .hm-card-dark p { color: rgba(255,255,255,.85); }
        .hm-card-dark a { color: #FF8A00; }
        .hm-journey { margin-top: 40px; text-align: center; }
        .hm-kicker { font-size: .72rem; font-weight: 800; letter-spacing: .2em; text-transform: uppercase; color: #078052; }
        .hm-journey h2, .hm-campus h2 { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; font-size: clamp(1.5rem, 3vw, 2.1rem); color: #1c1917; margin: 0 0 16px; text-transform: none; }
        .hm-steps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; text-align: left; }
        .hm-steps div { background: #faf7f5; border: 1px solid #ece7e4; border-radius: 16px; padding: 18px 20px; }
        .hm-steps span { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; font-size: 2rem; font-weight: 800; color: #cfe6da; }
        .hm-steps b { display: block; margin: 4px 0 6px; color: #1c1917; }
        .hm-steps p { margin: 0; color: #57534e; font-size: .88rem; line-height: 1.55; }
        .hm-campus { margin-top: 36px; }
        .hm-campus .hm-kicker, .hm-campus h2 { text-align: left; }
        .hm-photos { display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 14px; }
        .hm-photos figure { margin: 0; position: relative; border-radius: 18px; overflow: hidden; height: clamp(240px, 22vw, 340px); background: #1c1917; }
        .hm-photos img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .5s; }
        .hm-photos figure:hover img { transform: scale(1.05); }
        .hm-photos figcaption { position: absolute; inset: auto 0 0 0; padding: 36px 16px 14px; background: linear-gradient(180deg, transparent, rgba(0,0,0,.78)); color: #fff; display: flex; flex-direction: column; }
        .hm-photos figcaption span { font-size: .78rem; opacity: .85; }

        /* ── DYPIU brand layer ── */
        .hm-grid .search-bar-container { border: 1px solid #E2EAE5; border-radius: 12px; box-shadow: 0 8px 28px rgba(21,61,48,.08); }
        .hm-grid .search-bar-container input:focus, .hm-grid .search-bar-container select:focus { border-color: #0593D9 !important; box-shadow: 0 0 0 3px rgba(5,147,217,.2) !important; outline: none; }
        .hm-chip { border: 1px solid #E2EAE5; background: #F5F8F6; color: #263238; }
        .hm-chip:hover { border-color: #08A064; color: #078052; }
        .hm-chip.on { background: #08A064; border-color: #08A064; color: #fff; }
        .btn-search-submit { background: #08A064 !important; border-color: #08A064 !important; color: #fff !important; }
        .btn-search-submit:hover { background: #078052 !important; border-color: #078052 !important; }
        .hm-grid #open-positions h2.section-title { color: #153D30 !important; font-weight: 800; }
        .result-count-text { color: #64748B; }
        .hm-card { border: 1px solid #E2EAE5; border-radius: 12px; box-shadow: 0 4px 18px rgba(21,61,48,.06); }
        .hm-card h3 { color: #153D30; }
        .hm-card p { color: #64748B; }
        .hm-card a, .hm-card li button { color: #057CB8; }
        .hm-card a.hm-mail { background: #E5EEE9; color: #078052; }
        .hm-card-dark { background: #153D30; }
        .hm-card-dark h3 { color: #fff; }
        .hm-card-dark p { color: rgba(255,255,255,.86); }
        .hm-card-dark a { color: #FF8A00; font-weight: 800; }
        .hm-journey h2, .hm-campus h2 { color: #153D30; }
        .hm-steps div { background: #F5F8F6; border: 1px solid #dfe3e1; border-radius: 14px; box-shadow: 0 12px 30px rgba(21,61,48,.12); transition: transform .2s, box-shadow .2s; }
        .hm-steps div:hover { transform: translateY(-3px); box-shadow: 0 10px 26px rgba(21,61,48,.10); }
        .hm-steps span { color: #FF8A00; font-weight: 800; }
        .hm-steps b { color: #153D30; }
        .hm-steps p { color: #64748B; }
        .hm-photos figure { border-radius: 12px; background: #153D30; }
        .hm-photos figcaption { background: linear-gradient(180deg, transparent, rgba(21,61,48,.88)); }
        @media (max-width: 1200px) { .hm-grid { grid-template-columns: 1fr; } .hm-side { position: static; flex-direction: row; flex-wrap: wrap; } .hm-side > * { flex: 1 1 240px; } }
        @media (min-width: 900px) { .hm-title { white-space: nowrap; } }
        @media (max-width: 980px) {
          .hm-grid { grid-template-columns: 1fr; }
          .hm-side { position: static; }
          .hm-steps { grid-template-columns: repeat(4, 1fr); }
        }
        /* Phones and small tablets: rows of cards swipe sideways instead of stacking into a long scroll. */
        @media (max-width: 760px) {
          .hm-wrap { padding-left: 12px; padding-right: 12px; }
          .nt-bar { width: calc(100% - 20px); height: 42px; margin: 2px 10px 8px; border-radius: 10px; }
          .nt-label { padding: 0 10px; font-size: .62rem; letter-spacing: .07em; }
          .nt-item { gap: 8px; padding: 5px 0 5px 10px; font-size: .72rem; }
          .nt-dept { font-size: .68rem; }
          .nt-btn { min-height: 28px !important; padding: 4px 10px !important; border-radius: 999px; font-size: .64rem; letter-spacing: .03em; }
          .nt-sep { width: 5px; height: 5px; margin-left: 4px; }
          .cr-banner { padding: 22px 0 20px; }
          .cr-banner h1 { margin-bottom: 8px; font-size: 1.45rem; }
          .cr-crumb { font-size: .8rem; }
          .hm-ads { padding-top: 10px; }
          .hm-grid { display: block; width: 100%; min-width: 0; max-width: 100%; margin-top: 14px; }
          .hm-grid > #open-positions { width: 100% !important; min-width: 0 !important; max-width: 100% !important; }
          .hm-grid > .hm-side { width: auto; min-width: 0; max-width: none; margin-top: 18px; }
          .hm-grid #open-positions h2.section-title { flex: 0 1 auto; min-width: 0; font-size: clamp(1.1rem, 5.6vw, 1.35rem) !important; line-height: 1.08 !important; margin-bottom: 0 !important; }
          .section-header-row { align-items: baseline; align-content: baseline; flex-wrap: wrap; gap: 4px 8px; margin-bottom: 10px !important; }
          .result-count-text { flex: 0 0 auto; font-size: .76rem; white-space: nowrap; }
          .search-bar-container, .hm-grid .search-bar-container { width: 100%; padding: 12px; margin-bottom: 16px; border: 1px solid #cfe6da; border-radius: 16px; box-shadow: 0 12px 30px rgba(21,61,48,.12); box-sizing: border-box; overflow: hidden; }
          .search-grid { width: 100%; gap: 8px; }
          .search-input-field, .search-select-field, .btn-search-submit { width: 100%; min-width: 0; min-height: 44px; box-sizing: border-box; }
          .filter-checkbox-row { flex-wrap: wrap; gap: 7px; margin-top: 10px; padding-top: 10px; overflow: visible; }
          .filter-checkbox-row > span { flex: 1 0 100%; }
          .hm-chip { flex: 1 1 auto; min-width: 0; padding: 6px 10px; white-space: nowrap; }
          .btn-clear-filters { flex: 1 0 100%; min-height: 32px; margin-left: 0; padding: 4px 0; text-align: left; }
          .hm-cats, .hm-steps, .hm-photos, .hm-side {
            display: flex; flex-direction: row; flex-wrap: nowrap; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory;
            -webkit-overflow-scrolling: touch; scrollbar-width: none; margin-left: -12px; margin-right: -12px;
            padding: 4px 12px 14px; scroll-padding-left: 12px;
            overscroll-behavior-inline: contain;
          }
          .hm-cats::-webkit-scrollbar, .hm-steps::-webkit-scrollbar, .hm-photos::-webkit-scrollbar, .hm-side::-webkit-scrollbar { display: none; }
          .hm-cats > *, .hm-steps > *, .hm-photos > *, .hm-side > * { flex: 0 0 min(82vw, 310px); min-width: 0; scroll-snap-align: start; box-sizing: border-box; }
          .hm-photos figure { height: 190px; }
          .hm-steps div { padding: 14px 16px; }
          .hm-steps span { font-size: 1.6rem; }
          .hm-cat { padding: 18px 20px 16px; }
          .hm-cat-foot { flex-wrap: wrap; }
          .hm-cat-foot em { margin-left: 0; width: 100%; }
          .hm-journey { margin-top: 28px; }
          .hm-campus { margin-top: 24px; }
          .hm-journey h2, .hm-campus h2 { font-size: 1.28rem; margin-bottom: 10px; text-align: left; }
          .hm-card, .hm-cat { border-color: #dfe3e1; box-shadow: 0 12px 30px rgba(21,61,48,.12); }
          .cr-title, .cr-sub, .hm-card p, .hm-card a, .hm-card button { overflow-wrap: anywhere; word-break: normal; }
          .cr-table tbody tr:hover td { background: transparent; }
        }
      `}</style>

      {/* ─── NEW OPENINGS TICKER ─── */}
      {!loading && vacancies.length > 0 && (
        <div className="nt-bar" role="region" aria-label="New openings">
          <span className="nt-label">New Openings</span>
          <div className="nt-track">
            <div className={`nt-run${vacancies.length === 1 ? ' is-single' : ''}`} style={vacancies.length > 1 ? { animationDuration: `${Math.max(20, vacancies.length * 9)}s` } : undefined}>
              {(vacancies.length === 1 ? [0] : [0, 1]).map((copy) => (
                <div className="nt-set" key={copy} aria-hidden={copy === 1 ? 'true' : undefined}>
                  {[...vacancies]
                    .sort((a, b) => new Date(b.openingDate || b.createdAt || 0) - new Date(a.openingDate || a.createdAt || 0))
                    .map((job) => (
                      <span className="nt-item" key={`${copy}-${job.id}`}>
                        <b>{job.position || job.title}</b>
                        <span className="nt-dept">{job.department || (job.school && job.school.name) || ''}</span>
                        {job.deadline && <span className="nt-dept">Last date: {new Date(job.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
                        <button type="button" className="nt-btn" tabIndex={copy === 1 ? -1 : 0} onClick={() => setSelectedJobModal(job)}>Click here</button>
                        <i className="nt-sep" />
                      </span>
                    ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ─── PAGE BANNER ─── */}
      <section className="cr-banner" aria-label="Careers" style={{ backgroundImage: `linear-gradient(90deg, rgba(21,61,48,.94), rgba(21,61,48,.62)), url(${import.meta.env.BASE_URL}campus/campus.jpg)` }}>
        <div className="hm-wrap">
          <h1>Recruitments</h1>
          <nav className="cr-crumb" aria-label="Breadcrumb">Home / Recruitments</nav>
        </div>
      </section>

      {/* ─── ADVERTISEMENT CAROUSEL ─── */}
      {slides.length > 0 && (
        <section className="hm-wrap hm-ads" aria-label="Recruitment advertisements">
          <AdCarousel slides={slides} className="adc-home" />
        </section>
      )}

      {/* ─── OPEN POSITIONS SEARCH & ELONGATED VACANCY BOXES SECTION ─── */}
      <div className="hm-wrap hm-grid">
      <section id="open-positions" className="open-positions-section" aria-label="Open Positions">
        <div className="section-header-row">
          <h2 className="section-title">CURRENT OPENINGS</h2>
          <span className="result-count-text">
            ({filteredVacancies.length} {filteredVacancies.length === 1 ? 'role' : 'roles'})
          </span>
        </div>

        {/* SEARCH & FILTERS BAR */}
        <div className="search-bar-container">
          <div className="search-grid">
            {/* 1. Keyword / Role Input */}
            <input
              type="text"
              className="search-input-field"
              placeholder="Search by role, keyword or department..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />

            {/* 2. Department / School Dropdown */}
            <select
              className="search-select-field"
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
            >
              <option value="">All Departments</option>
              {departmentsList.map((dept, idx) => (
                <option key={idx} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            {/* 3. Job Type / Category Dropdown */}
            <select
              className="search-select-field"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
            >
              <option value="">All Job Types</option>
              {categoryKeys.map((k) => <option key={k} value={k}>{categoryLabel(k)}</option>)}
            </select>

            {/* 4. Search Submit Button */}
            <button
              className="btn-search-submit"
              onClick={() => {}}
            >
              Search
            </button>
          </div>

          {/* Classification chips */}
          <div className="filter-checkbox-row">
            <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b' }}>Classification:</span>
            <button type="button" className={`hm-chip${!selectedCategory ? ' on' : ''}`} onClick={() => setCategory('')}>All ({vacancies.length})</button>
            {categoryKeys.map((k) => (
              <button key={k} type="button" className={`hm-chip${selectedCategory === k ? ' on' : ''}`} onClick={() => setCategory(k)}>
                {categoryLabel(k)} ({vacancies.filter((v) => categoryKey(v) === k).length})
              </button>
            ))}

            {(searchQuery || selectedDept || selectedCategory) && (
              <button className="btn-clear-filters" onClick={clearAllFilters}>
                Clear all filters
              </button>
            )}
          </div>
        </div>

        {/* VACANCY LIST — ELONGATED RECTANGULAR BOXES */}
        {loading ? (
          <div className="empty-jobs-container">
            Loading active vacancies...
          </div>
        ) : filteredVacancies.length === 0 ? (
          <div className="empty-jobs-container">
            No current openings available.
          </div>
        ) : (
          <div className="cr-table-wrap">
            <table className="cr-table">
              <thead>
                <tr>
                  <th style={{ width: 56 }}>S. No.</th>
                  <th style={{ width: 150 }}>Vacancy Number</th>
                  <th>Title</th>
                  <th style={{ width: 130 }}>Category</th>
                  <th style={{ width: 120 }}>Last Date</th>
                  <th style={{ width: 150 }}>Apply / View</th>
                </tr>
              </thead>
              <tbody>
                {filteredVacancies.map((job, idx) => {
                  const jobTitle = job.position || job.title || 'Academic / Staff Role';
                  const jobDept = job.department || (job.school && job.school.name) || 'D Y Patil International University';
                  const openingsCount = job.numPositions || job.openings || job.positionsCount || 1;
                  const posterPath = findPosterForJob(job, schools);
                  const posterMediaUrl = posterPath ? getMediaUrl(posterPath) : null;
                  return (
                    <tr key={job.id}>
                      <td>{idx + 1}</td>
                      <td>{job.vacancyNumber || '—'}</td>
                      <td>
                        <div className="cr-title">{jobTitle}</div>
                        <div className="cr-sub">{jobDept} &bull; {job.location || 'Akurdi, Pune'} &bull; {openingsCount} {openingsCount === 1 ? 'opening' : 'openings'} &bull; {job.employmentType || 'Full Time'}</div>
                        {posterMediaUrl && (
                          <button type="button" className="cr-link" onClick={() => setActivePosterUrl(posterMediaUrl)}>&rsaquo; Detailed Advertisement</button>
                        )}
                      </td>
                      <td>{categoryLabel(categoryKey(job))}</td>
                      <td>{job.deadline ? new Date(job.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</td>
                      <td>
                        <button type="button" className="cr-link cr-apply" onClick={() => navigate(`/apply?jobId=${job.id}`)}>Apply Online</button>
                        <button type="button" className="cr-link" onClick={() => setSelectedJobModal(job)}>&rsaquo; View Details</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <aside className="hm-side" aria-label="Help and links">
        <div className="hm-card hm-card-dark">
          <h3>Why DYPIU</h3>
          <p>An interdisciplinary university in Akurdi, Pune, with schools spanning engineering, design, management, sciences and more.</p>
          <a href="https://www.dypiu.ac.in" target="_blank" rel="noopener noreferrer">Visit dypiu.ac.in &rarr;</a>
        </div>
        <div className="hm-card">
          <h3>Drop your resume</h3>
          <p>Choose the type of position you want to apply for.</p>
          <button type="button" className="hm-resume-toggle" onClick={() => setResumeChoiceOpen((open) => !open)} aria-expanded={resumeChoiceOpen} aria-controls="resume-position-choices">
            Drop your resume
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
          </button>
          {resumeChoiceOpen && (
            <div className="hm-resume-options" id="resume-position-choices">
              <button type="button" onClick={() => navigate('/teaching')}>Teaching</button>
              <button type="button" onClick={() => navigate('/non-teaching')}>Non-Teaching</button>
            </div>
          )}
        </div>
        <div className="hm-card">
          <h3>Quick links</h3>
          <ul>
            <li><button type="button" onClick={() => navigate('/advertisments')}>All advertisements</button></li>
            <li><button type="button" onClick={() => navigate('/login')}>Candidate login</button></li>
          </ul>
        </div>
      </aside>
      </div>

      {/* ─── APPLICATION JOURNEY ─── */}
      <section className="hm-wrap hm-journey" aria-label="How to apply">
        <h2>Your 4-step application journey</h2>
        <div className="hm-steps">
          <div><span>01</span><b>Select an opening</b><p>Review the eligibility and qualifications of each vacancy.</p></div>
          <div><span>02</span><b>Apply online</b><p>Create a candidate account and submit your application form.</p></div>
          <div><span>03</span><b>Document verification</b><p>Upload the documents HR requests and track their status.</p></div>
          <div><span>04</span><b>Interview &amp; offer</b><p>Shortlisted candidates are called for interview by the selection committee.</p></div>
        </div>
      </section>

      {/* ─── CAMPUS ─── */}
      <section className="hm-wrap hm-campus" aria-label="Campus life">
        <h2>Life &amp; environment at DYPIU</h2>
        <div className="hm-photos">
          {[
            [`${import.meta.env.BASE_URL}campus/campus.jpg`, 'The campus', 'Our Akurdi campus'],
            [`${import.meta.env.BASE_URL}campus/convocation.jpg`, 'Convocation', 'Celebrating our graduates'],
            [`${import.meta.env.BASE_URL}campus/smart-factory.jpg`, 'Smart Factory Centre of Excellence', 'Industry-linked research']
          ].map(([src, label, caption]) => (
            <figure key={src}>
              <img src={src} alt={label} loading="lazy" onError={(e) => { e.currentTarget.closest('figure').style.display = 'none'; }} />
              <figcaption><b>{label}</b><span>{caption}</span></figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* ─── VACANCY DETAILS POP-UP MODAL ─── */}
      {selectedJobModal && (
        <div className="portal-modal-overlay" onClick={() => setSelectedJobModal(null)}>
          <div className="portal-modal-card" onClick={(e) => e.stopPropagation()}>
            <button className="portal-modal-close-btn" onClick={() => setSelectedJobModal(null)}>✕</button>

            <div className="modal-eyebrow">D Y PATIL INTERNATIONAL UNIVERSITY &bull; RECRUITMENT SPECIFICATION</div>
            <h2 className="modal-job-title">{selectedJobModal.position || selectedJobModal.title}</h2>
            <div className="modal-job-dept">
              {selectedJobModal.department || (selectedJobModal.school && selectedJobModal.school.name)} &bull; {selectedJobModal.type === 'TEACHING' ? 'Teaching Faculty' : 'Non-Teaching Staff'}
            </div>

            <div className="modal-meta-grid">
              <div className="modal-meta-item">
                <span>Openings</span>
                <strong>{selectedJobModal.openings || selectedJobModal.positionsCount || 1} Positions</strong>
              </div>
              <div className="modal-meta-item">
                <span>Campus</span>
                <strong>{selectedJobModal.location || 'Akurdi, Pune'}</strong>
              </div>
              <div className="modal-meta-item">
                <span>Employment Type</span>
                <strong>{selectedJobModal.employmentType || 'Full Time'}</strong>
              </div>
              <div className="modal-meta-item">
                <span>Deadline</span>
                <strong>
                  {selectedJobModal.deadline 
                    ? new Date(selectedJobModal.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                    : 'Open until filled'}
                </strong>
              </div>
            </div>

            {/* Description */}
            <div className="modal-section-block">
              <h4>Role Description & Scope</h4>
              <p>
                {selectedJobModal.description || 'Responsible for academic instruction, student mentoring, research supervision, and departmental development at DYPIU.'}
              </p>
            </div>

            {/* Qualifications & Experience */}
            {(selectedJobModal.qualification || selectedJobModal.experience) && (
              <div className="modal-section-block">
                <h4>Qualifications & Experience</h4>
                {selectedJobModal.qualification && (
                  <p style={{ marginBottom: '6px' }}>
                    <strong>Academic:</strong> {selectedJobModal.qualification}
                  </p>
                )}
                {selectedJobModal.experience && (
                  <p>
                    <strong>Experience:</strong> {selectedJobModal.experience}
                  </p>
                )}
              </div>
            )}

            {/* Advertisement Poster Preview inside Details */}
            {(() => {
              const modalPosterPath = findPosterForJob(selectedJobModal, schools);
              if (!modalPosterPath) return null;
              const modalPosterMediaUrl = getMediaUrl(modalPosterPath);
              return (
                <div className="modal-section-block">
                  <h4>Recruitment Advertisement Poster</h4>
                  <div style={{ textAlign: 'center', marginTop: '10px' }}>
                    <img 
                      src={modalPosterMediaUrl} 
                      alt="Official Recruitment Poster" 
                      style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '8px', border: '1px solid #cbd5e1', cursor: 'pointer' }}
                      onClick={() => setActivePosterUrl(modalPosterMediaUrl)}
                    />
                  </div>
                </div>
              );
            })()}

            <div className="modal-action-footer">
              <button 
                className="btn-modal-apply-now"
                onClick={() => {
                  const jobId = selectedJobModal.id;
                  setSelectedJobModal(null);
                  navigate(`/apply?jobId=${jobId}`);
                }}
              >
                Proceed to Apply Now &rarr;
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── ADVERTISEMENT POSTER POP-UP MODAL ─── */}
      {activePosterUrl && (
        <div className="portal-modal-overlay" onClick={() => setActivePosterUrl(null)}>
          <div className="poster-modal-card" onClick={(e) => e.stopPropagation()}>
            <button className="portal-modal-close-btn" onClick={() => setActivePosterUrl(null)} title="Close">✕</button>
            <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '14px', padding: '0 52px', boxSizing: 'border-box' }}>
              <h3 style={{ margin: 0, color: '#078052', fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", fontSize: '1.3rem', textAlign: 'center', fontWeight: 700 }}>
                Official Recruitment Advertisement
              </h3>
            </div>
            <div style={{
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              width: '100%',
              maxWidth: '100%',
              maxHeight: 'calc(88vh - 65px)',
              overflow: 'hidden'
            }}>
              <img 
                src={activePosterUrl} 
                alt="Official Recruitment Poster" 
                style={{
                  display: 'block',
                  maxWidth: '100%',
                  maxHeight: 'calc(85vh - 75px)',
                  width: 'auto',
                  height: 'auto',
                  objectFit: 'contain',
                  borderRadius: '6px',
                  boxShadow: '0 4px 20px rgba(0, 0, 0, 0.15)',
                  margin: '0 auto'
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Home;
