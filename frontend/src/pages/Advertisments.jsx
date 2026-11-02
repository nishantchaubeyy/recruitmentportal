import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../utils/api';
import AdCarousel from '../components/AdCarousel';

function Advertisments() {
  const navigate = useNavigate();
  const [vacancies, setVacancies] = useState([]);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [vacanciesData, schoolsData] = await Promise.all([
        apiRequest('/public/vacancies').catch(() => []),
        apiRequest('/public/schools').catch(() => [])
      ]);
      setVacancies(Array.isArray(vacanciesData) ? vacanciesData : []);
      setSchools(Array.isArray(schoolsData) ? schoolsData : []);
    } catch (err) {
      console.error('Failed to fetch vacancy advertisements:', err);
      setError(err.message || 'Failed to load advertisements');
    } finally {
      setLoading(false);
    }
  };

  // Filter School Posters and Job Posters with active uploaded images
  const schoolPosters = schools.filter(s => Boolean(s.posterUrl || s.recruitmentPosterUrl));
  const jobPosters = vacancies.filter(j => Boolean(j.posterUrl));
  const slides = [
    ...schoolPosters.map((s) => ({ id: `school-${s.id}`, url: s.posterUrl || s.recruitmentPosterUrl, title: `Recruitment poster for ${s.name}`, subtitle: s.name })),
    ...jobPosters.map((j) => ({ id: `job-${j.id}`, url: j.posterUrl, title: `Recruitment poster for ${j.position}`, subtitle: j.position }))
  ].filter((slide, index, allSlides) => allSlides.findIndex((candidate) => candidate.url === slide.url) === index);
  const hasAnyPosters = schoolPosters.length > 0 || jobPosters.length > 0;

  return (
    <div style={{ backgroundColor: '#ffffff', minHeight: '100vh', paddingBottom: '80px' }}>
      {/* ─── SIMPLE, FORMAL UNIVERSITY HEADER SECTION ─── */}
      <div
        style={{
          backgroundColor: '#ffffff',
          padding: '14px 24px 12px',
          textAlign: 'center',
          borderBottom: '2px solid #078052'
        }}
      >
        <div style={{ maxWidth: '900px', margin: '0 auto' }}>
          <div style={{ textAlign: 'left', marginBottom: '4px' }}>
            <button
              onClick={() => navigate(-1)}
              style={{
                background: 'none',
                border: 'none',
                color: '#078052',
                fontSize: '0.95rem',
                fontWeight: 700,
                cursor: 'pointer',
                padding: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              &larr; Back
            </button>
          </div>
          <h1
            style={{
              margin: 0,
              color: '#078052',
              fontSize: 'clamp(1.2rem, 2.4vw, 1.7rem)',
              fontWeight: 800,
              fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
              letterSpacing: '0.5px',
              textTransform: 'uppercase',
              lineHeight: 1.2,
              textAlign: 'center'
            }}
          >
            FACULTY & VACANCY ADVERTISEMENTS
          </h1>
        </div>
      </div>

      {/* ─── MAIN CONTENT LISTINGS ─── */}
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '14px 16px 0' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '80px 0', color: '#64748b' }}>
            <div className="spinner" style={{ margin: '0 auto 16px auto' }}></div>
            <p style={{ fontWeight: 700, fontSize: '1rem', color: '#171717' }}>Loading recruitment advertisements...</p>
          </div>
        ) : error ? (
          <div
            style={{
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              padding: '20px 24px',
              borderRadius: '12px',
              color: '#b91c1c',
              fontSize: '0.95rem',
              textAlign: 'center',
              maxWidth: '600px',
              margin: '0 auto'
            }}
          >
            {error}
          </div>
        ) : !hasAnyPosters ? (
          <p style={{ textAlign: 'center', color: '#64748b', padding: '60px 0' }}>No advertisements are published right now. Please check back soon.</p>
        ) : (
          <>
            <AdCarousel slides={slides} />
          </>
        )}
      </div>
    </div>
  );
}

export default Advertisments;
