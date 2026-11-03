import React from 'react';

const labelStyle = { display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '4px' };
const listStyle = { maxHeight: '260px', overflowY: 'auto', background: '#fff', border: '1px solid #E2E8F0', borderRadius: '6px', padding: '6px 10px' };
const rowStyle = { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', padding: '3px 0', cursor: 'pointer', margin: 0, fontWeight: 500, color: '#0F172A' };
const boxStyle = { width: '16px', height: '16px', margin: 0, padding: 0, flexShrink: 0, accentColor: '#7A1F2B' };

/** Selector for which vacancies a panelist may sit on: category, then department, then specific vacancies. */
function PanelScopeFields({ scope, onChange, vacancies }) {
  const toggle = (key, value) => {
    const list = scope[key];
    onChange({ ...scope, [key]: list.includes(value) ? list.filter((x) => x !== value) : [...list, value] });
  };
  const scoped = vacancies.filter((v) => !scope.types.length || scope.types.includes(v.type));
  const departments = [...new Set(scoped.map((v) => v.department).filter(Boolean))].sort();

  return (
    <div style={{ padding: '14px', border: '1px solid #E2E8F0', borderRadius: '8px', background: '#F8FAFC' }}>
      <label style={labelStyle}>Allowed to panel (leave empty for all vacancies)</label>
      <div style={{ display: 'flex', gap: '16px', margin: '6px 0 12px' }}>
        {[['TEACHING', 'Teaching'], ['NON_TEACHING', 'Non-Teaching']].map(([val, label]) => (
          <label key={val} style={{ ...rowStyle, fontSize: '0.88rem' }}>
            <input type="checkbox" style={boxStyle} checked={scope.types.includes(val)} onChange={() => toggle('types', val)} /> {label}
          </label>
        ))}
      </div>

      <div style={labelStyle}>Departments / schools (optional)</div>
      <div style={{ ...listStyle, marginBottom: '12px' }}>
        {departments.length === 0 ? <span style={{ fontSize: '0.8rem', color: '#94A3B8' }}>No vacancies found.</span> : departments.map((d) => (
          <label key={d} style={rowStyle}>
            <input type="checkbox" style={boxStyle} checked={scope.departments.includes(d)} onChange={() => toggle('departments', d)} /> {d}
          </label>
        ))}
      </div>

      <div style={labelStyle}>Specific vacancies (optional)</div>
      <div style={{ ...listStyle, maxHeight: '260px' }}>
        {scoped.length === 0 ? <span style={{ fontSize: '0.8rem', color: '#94A3B8' }}>No vacancies found.</span> : scoped.map((v) => (
          <label key={v.id} style={rowStyle}>
            <input type="checkbox" style={boxStyle} checked={scope.jobIds.includes(v.id)} onChange={() => toggle('jobIds', v.id)} />
            <span style={{ minWidth: 0 }}><strong>{v.vacancyNumber}</strong> · {v.position} <span style={{ color: '#94A3B8' }}>({v.department})</span></span>
          </label>
        ))}
      </div>
      <div style={{ fontSize: '0.74rem', color: '#64748B', marginTop: '8px' }}>
        The category narrows first. Then the panelist may sit on vacancies in the ticked departments or the ticked vacancies. Nothing ticked in either list means every vacancy in the category.
      </div>
    </div>
  );
}

export default PanelScopeFields;
