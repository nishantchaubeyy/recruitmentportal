import React, { useState, useEffect, useContext, useRef } from 'react';
import { useNavigate, useParams, Link, useSearchParams } from 'react-router-dom';
import { apiRequest, getMediaUrl } from '../utils/api';
import { AuthContext } from '../context/AuthContext';

function compressPosterImage(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const MAX_DIM = 1600;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        } else {
          resolve(e.target.result);
        }
      };
      img.onerror = () => resolve(e.target.result);
      img.src = e.target.result;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

const linkButtonStyle = { background: 'none', border: 'none', padding: 0, marginTop: '6px', color: '#0f172a', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', textAlign: 'left', letterSpacing: 'normal', textTransform: 'none' };

function AdminCreateJob() {
  const { id } = useParams(); // If id exists, it's Edit mode
  const isEditMode = Boolean(id);
  const { can } = useContext(AuthContext);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialType = searchParams.get('type') === 'CUSTOM' ? 'CUSTOM' : 'TEACHING';

  const [formData, setFormData] = useState({
    vacancyNumber: '',
    type: initialType,
    customCategory: searchParams.get('type') === 'CUSTOM' ? (searchParams.get('category') || '') : '',
    customLabel: searchParams.get('type') === 'CUSTOM' ? (searchParams.get('category') || '') : '',
    schoolId: '',
    departmentId: '',
    positionId: '',
    schoolName: '',
    position: '',
    department: '',
    employmentType: initialType === 'CUSTOM' ? '' : 'Full Time',
    numPositions: 1,
    location: 'Pune',
    qualification: '',
    experience: '',
    skills: '',
    salaryScale: '',
    description: '',
    eligibilityCriteria: '',
    requiredDocuments: 'CV/Resume, Educational Certificates, Experience Letters',
    posterUrl: '',
    openingDate: new Date().toISOString().split('T')[0],
    deadline: '',
    status: 'DRAFT',
    postsByCategory: {},
    extensionReason: ''
  });
  const [originalDeadline, setOriginalDeadline] = useState('');

  const [schools, setSchools] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [positions, setPositions] = useState([]);

  // Custom vacancies pick from the same lists, with "Other" to type something that is not on them yet.
  const OTHER = '__other__';
  const [customSchoolOther, setCustomSchoolOther] = useState(false);
  const [customDeptOther, setCustomDeptOther] = useState(false);
  const [customPositionOther, setCustomPositionOther] = useState(false);

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // 1. Fetch Schools when Vacancy Type changes
  useEffect(() => {
    fetchSchools(formData.type);
  }, [formData.type]);

  // 2. Fetch Departments when School changes
  useEffect(() => {
    if (formData.schoolId) {
      fetchDepartments(formData.schoolId);
    } else {
      setDepartments([]);
      setPositions([]);
    }
  }, [formData.schoolId]);

  // 3. Fetch Positions when Department changes
  useEffect(() => {
    if (formData.departmentId) {
      fetchPositions(formData.departmentId);
    } else {
      setPositions([]);
    }
  }, [formData.departmentId]);

  // If Edit Mode, fetch existing vacancy data
  useEffect(() => {
    if (isEditMode) {
      fetchExistingJob(id);
    }
  }, [id]);

  // A saved custom vacancy keeps only text ("School - Department"), so rebuild the dropdown choices from it.
  const rebuiltCustom = useRef(false);
  useEffect(() => {
    if (!isEditMode || formData.type !== 'CUSTOM' || rebuiltCustom.current || schools.length === 0 || !formData.department) return;
    const text = formData.department.trim();
    const lower = text.toLowerCase();
    const school = schools
      .filter((s) => lower === s.name.trim().toLowerCase() || lower.startsWith(`${s.name.trim().toLowerCase()} - `))
      .sort((a, b) => b.name.length - a.name.length)[0];
    // No match yet may just mean the full school list has not arrived; the effect runs again when it does.
    if (!school) return;
    rebuiltCustom.current = true;
    const rest = text.slice(school.name.trim().length).replace(/^\s*-\s*/, '');
    setFormData((prev) => ({ ...prev, schoolId: school.id, schoolName: school.name, department: rest }));
    if (rest) setCustomDeptOther(true);
  }, [isEditMode, formData.type, formData.department, schools]);

  const fetchSchools = async (type) => {
    try {
      const query = type === 'CUSTOM' ? '' : `?type=${type}`;
      const data = await apiRequest(`/admin/schools${query}`);
      setSchools(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Fetch schools error:', err);
    }
  };

  const fetchDepartments = async (schId) => {
    try {
      const data = await apiRequest(`/admin/schools/${schId}/departments`);
      setDepartments(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Fetch departments error:', err);
    }
  };

  const fetchPositions = async (deptId) => {
    try {
      const data = await apiRequest(`/admin/departments/${deptId}/positions`);
      setPositions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Fetch positions error:', err);
    }
  };

  const fetchExistingJob = async (jobId) => {
    setLoading(true);
    try {
      const data = await apiRequest(`/admin/vacancies/${jobId}`);
      if (data) {
        setFormData({
          vacancyNumber: data.vacancyNumber || '',
          type: data.type || 'TEACHING',
          customCategory: data.customCategory || data.customLabel || '',
          customLabel: data.customLabel || data.customCategory || '',
          schoolId: data.schoolId || '',
          departmentId: data.departmentId || '',
          positionId: data.positionId || '',
          position: data.position || '',
          department: data.department || '',
          employmentType: data.employmentType || 'Full Time',
          numPositions: data.numPositions || 1,
          location: data.location || '',
          qualification: data.qualification || '',
          experience: data.experience || '',
          skills: data.skills || '',
          salaryScale: data.salaryScale || '',
          description: data.description || '',
          eligibilityCriteria: data.eligibilityCriteria || '',
          requiredDocuments: data.requiredDocuments || '',
          posterUrl: data.posterUrl || '',
          openingDate: data.openingDate ? data.openingDate.split('T')[0] : new Date().toISOString().split('T')[0],
          deadline: data.deadline ? data.deadline.split('T')[0] : '',
          status: data.status || 'DRAFT',
          postsByCategory: (() => { try { return data.postsByCategory ? JSON.parse(data.postsByCategory) : {}; } catch { return {}; } })(),
          extensionReason: ''
        });
        setOriginalDeadline(data.deadline ? data.deadline.split('T')[0] : '');
      }
    } catch (err) {
      setErrorMsg('Failed to load existing vacancy details.');
    } finally {
      setLoading(false);
    }
  };

  const handleTypeChange = (e) => {
    const newType = e.target.value;
    setCustomSchoolOther(false);
    setCustomDeptOther(false);
    setCustomPositionOther(false);
    setFormData((prev) => ({
      ...prev,
      type: newType,
      schoolId: '',
      departmentId: '',
      positionId: '',
      schoolName: '',
      customCategory: newType === 'CUSTOM' ? (prev.customCategory || '') : '',
      customLabel: newType === 'CUSTOM' ? (prev.customLabel || '') : '',
      employmentType: newType === 'CUSTOM' ? '' : 'Full Time',
      position: '',
      department: ''
    }));
  };

  // ---- Custom vacancy: School -> Department -> Position, each list depends on the one before ----
  const handleCustomSchoolChange = (e) => {
    const value = e.target.value;
    setCustomDeptOther(false);
    setCustomPositionOther(false);
    if (value === OTHER) {
      setCustomSchoolOther(true);
      setFormData((prev) => ({ ...prev, schoolId: '', departmentId: '', positionId: '', schoolName: '', department: '', position: '' }));
      return;
    }
    setCustomSchoolOther(false);
    const school = schools.find((s) => s.id === value);
    setFormData((prev) => ({ ...prev, schoolId: value, departmentId: '', positionId: '', schoolName: school ? school.name : '', department: '', position: '' }));
  };

  const handleCustomDepartmentChange = (e) => {
    const value = e.target.value;
    setCustomPositionOther(false);
    if (value === OTHER) {
      setCustomDeptOther(true);
      setFormData((prev) => ({ ...prev, departmentId: '', positionId: '', department: '', position: '' }));
      return;
    }
    setCustomDeptOther(false);
    const dept = departments.find((d) => d.id === value);
    setFormData((prev) => ({ ...prev, departmentId: value, positionId: '', department: dept ? dept.name : '', position: '' }));
  };

  const handleCustomPositionChange = (e) => {
    const value = e.target.value;
    if (value === OTHER) {
      setCustomPositionOther(true);
      setFormData((prev) => ({ ...prev, positionId: '', position: '' }));
      return;
    }
    setCustomPositionOther(false);
    const pos = positions.find((p) => p.id === value);
    setFormData((prev) => ({ ...prev, positionId: value, position: pos ? pos.title : '' }));
  };

  const handleSchoolChange = (e) => {
    const schId = e.target.value;
    const selectedSch = schools.find((s) => s.id === schId);

    setFormData((prev) => ({
      ...prev,
      schoolId: schId,
      departmentId: '',
      positionId: '',
      position: '',
      department: selectedSch ? selectedSch.name : ''
    }));
  };

  const handleDepartmentChange = (e) => {
    const deptId = e.target.value;
    const selectedDept = departments.find((d) => d.id === deptId);

    setFormData((prev) => ({
      ...prev,
      departmentId: deptId,
      positionId: '',
      position: ''
    }));
  };

  const handlePositionChange = (e) => {
    const posVal = e.target.value;
    // Check if selecting an existing position ID or typing custom string
    const selectedPos = positions.find((p) => p.id === posVal || p.title === posVal);

    if (selectedPos) {
      setFormData((prev) => ({
        ...prev,
        positionId: selectedPos.id,
        position: selectedPos.title
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        positionId: '',
        position: posVal
      }));
    }
  };

  const handleSubmit = async (targetStatus) => {
    setSubmitting(true);
    setErrorMsg('');

    const payload = {
      ...formData,
      status: targetStatus || formData.status
    };

    if (payload.type === 'CUSTOM') {
      payload.schoolId = null;
      payload.departmentId = null;
      payload.positionId = null;
      const schPart = (formData.schoolName || '').trim();
      const deptPart = (formData.department || '').trim();
      if (schPart && deptPart && !deptPart.toLowerCase().includes(schPart.toLowerCase())) {
        payload.department = `${schPart} - ${deptPart}`;
      } else {
        payload.department = deptPart || schPart;
      }
      payload.schoolName = schPart;
      payload.customCategory = formData.customCategory || formData.customLabel || '';
      payload.customLabel = formData.customCategory || formData.customLabel || '';
      if (!payload.employmentType) {
        payload.employmentType = 'Contract / Visiting';
      }
    }

    if (payload.type === 'CUSTOM') {
      if (!(formData.schoolName || '').trim() && !(formData.department || '').trim()) {
        setErrorMsg('Choose or type the School / Faculty / Center this role belongs to.');
        setSubmitting(false);
        return;
      }
    } else {
      if (!formData.schoolId) {
        setErrorMsg('Select the School / Institute for this vacancy.');
        setSubmitting(false);
        return;
      }
      if (departments.length > 0 && !formData.departmentId) {
        setErrorMsg('Select the Department for this vacancy.');
        setSubmitting(false);
        return;
      }
    }

    if (!payload.position || !payload.qualification || !payload.experience || !payload.description || !payload.deadline) {
      setErrorMsg('Please fill in all mandatory fields: Position, Qualification, Experience, Description, and Deadline.');
      setSubmitting(false);
      return;
    }

    if (payload.type === 'CUSTOM' && !payload.customCategory && !payload.customLabel) {
      setErrorMsg('Category / Label is required for Custom Vacancies (e.g. Visiting Faculty, Project Fellow, Internship).');
      setSubmitting(false);
      return;
    }

    // Dates and counts: catch what would otherwise create a vacancy nobody can apply to.
    const positionsCount = Number(payload.numPositions);
    let dateProblem = '';
    if (!Number.isInteger(positionsCount) || positionsCount < 1) {
      dateProblem = 'Number of positions must be a whole number of at least 1.';
    } else if (payload.openingDate && payload.deadline && payload.deadline < payload.openingDate) {
      dateProblem = 'The application deadline cannot be before the opening date.';
    } else if (isEditMode && originalDeadline && payload.deadline !== originalDeadline && !String(payload.extensionReason || '').trim()) {
      dateProblem = 'You changed the deadline. Please give a reason for the change.';
    } else if (Object.values(payload.postsByCategory || {}).reduce((n, v) => n + (Number(v) || 0), 0) > positionsCount) {
      dateProblem = 'The posts reserved by category add up to more than the number of openings.';
    } else if (payload.status === 'PUBLISHED' && payload.deadline < new Date().toISOString().split('T')[0]) {
      dateProblem = 'The deadline is already in the past, so applicants could not apply. Choose a later deadline before publishing.';
    }
    if (dateProblem) {
      setErrorMsg(dateProblem);
      setSubmitting(false);
      return;
    }

    try {
      const endpoint = isEditMode ? `/admin/vacancies/${id}` : '/admin/vacancies';
      const method = isEditMode ? 'PUT' : 'POST';

      await apiRequest(endpoint, {
        method,
        body: JSON.stringify(payload)
      });

      navigate('/admin/jobs');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>Loading form...</div>;
  }

  return (
    <div style={{ padding: '24px 32px', maxWidth: '960px' }}>
      {/* Top Bar */}
      <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <Link to="/admin/jobs" style={{ color: '#64748b', textDecoration: 'none', fontSize: '0.88rem', fontWeight: 600 }}>
            &larr; Back to Vacancies List
          </Link>
          <h2 style={{ margin: '6px 0 0 0', color: '#0f172a', fontSize: '1.5rem', fontWeight: 800 }}>
            {isEditMode ? 'Edit Vacancy Opening' : 'CREATE VACANCY'}
          </h2>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            type="button"
            onClick={() => handleSubmit('DRAFT')}
            disabled={submitting}
            style={draftBtnStyle}
          >
            Save Draft
          </button>
          <button
            type="button"
            onClick={() => handleSubmit('PUBLISHED')}
            disabled={submitting}
            style={publishBtnStyle}
          >
            {submitting ? 'Publishing...' : 'Publish Vacancy'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', padding: '14px 18px', borderRadius: '10px', marginBottom: '20px', fontSize: '0.9rem', fontWeight: 600 }}>
          Error: {errorMsg}
        </div>
      )}

      {/* Clean Basic Form Card */}
      <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '30px', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
        <form onSubmit={(e) => e.preventDefault()}>
          {/* SECTION 1: VACANCY CLASSIFICATION */}
          <div style={sectionBoxStyle}>
            <h4 style={sectionTitleStyle}>1. Classification & Position Details</h4>

            {formData.type === 'CUSTOM' ? (
              /* ============================================================== */
              /* CUSTOM VACANCY: STRICTLY BLANK TEXT INPUT FIELDS (NO DROPDOWNS) */
              /* ============================================================== */
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                  <div style={formGroupStyle}>
                    <label style={labelStyle}>Vacancy Type *</label>
                    <select style={selectStyle} value={formData.type} onChange={handleTypeChange}>
                      <option value="TEACHING">Teaching</option>
                      <option value="NON_TEACHING">Non-Teaching</option>
                      <option value="CUSTOM">Custom</option>
                    </select>
                  </div>

                  <div style={formGroupStyle}>
                    <label style={labelStyle}>Category / Label *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Visiting Faculty, Chair Professor, Consultant, Internship"
                      style={inputStyle}
                      value={formData.customCategory}
                      onChange={(e) => setFormData({ ...formData, customCategory: e.target.value, customLabel: e.target.value })}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '16px' }}>
                  {/* 1. School / Faculty / Center: every school and division, or type a new one */}
                  <div style={formGroupStyle}>
                    <label style={labelStyle}>School / Faculty / Center *</label>
                    <select style={selectStyle} value={customSchoolOther ? OTHER : formData.schoolId} onChange={handleCustomSchoolChange}>
                      <option value="">-- Select School / Faculty / Center --</option>
                      {schools.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                      <option value={OTHER}>Other — type a new name…</option>
                    </select>
                    {customSchoolOther && (
                      <input
                        type="text"
                        placeholder="e.g. School of Digital Sciences"
                        style={{ ...inputStyle, marginTop: '8px' }}
                        value={formData.schoolName || ''}
                        onChange={(e) => setFormData({ ...formData, schoolName: e.target.value })}
                      />
                    )}
                    {isEditMode && !formData.schoolName && formData.department && (
                      <small style={{ color: '#64748b', marginTop: '4px' }}>Currently saved as: {formData.department}</small>
                    )}
                  </div>

                  {/* 2. Department / Specialization: that school's departments, or type one */}
                  <div style={formGroupStyle}>
                    <label style={labelStyle}>Department / Specialization</label>
                    {formData.schoolId && departments.length > 0 && !customDeptOther ? (
                      <select style={selectStyle} value={formData.departmentId} onChange={handleCustomDepartmentChange}>
                        <option value="">-- Select Department --</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                        <option value={OTHER}>Other — type a specialization…</option>
                      </select>
                    ) : (
                      <input
                        type="text"
                        placeholder="e.g. Machine Learning & Robotics"
                        style={inputStyle}
                        value={formData.department}
                        onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                      />
                    )}
                    {customDeptOther && departments.length > 0 && (
                      <button type="button" onClick={() => { setCustomDeptOther(false); setFormData((prev) => ({ ...prev, department: '' })); }} style={linkButtonStyle}>← choose from the list</button>
                    )}
                  </div>

                  {/* 3. Position / Role: that department's roles, or type a new title */}
                  <div style={formGroupStyle}>
                    <label style={labelStyle}>Position / Role Title *</label>
                    {formData.departmentId && positions.length > 0 && !customPositionOther ? (
                      <select style={selectStyle} value={formData.positionId} onChange={handleCustomPositionChange}>
                        <option value="">-- Select Role --</option>
                        {positions.map((p) => (
                          <option key={p.id} value={p.id}>{p.title}</option>
                        ))}
                        <option value={OTHER}>Other — type a new role title…</option>
                      </select>
                    ) : (
                      <input
                        type="text"
                        required
                        placeholder="e.g. Visiting Professor - Artificial Intelligence"
                        style={inputStyle}
                        value={formData.position}
                        onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                      />
                    )}
                    {customPositionOther && positions.length > 0 && (
                      <button type="button" onClick={() => { setCustomPositionOther(false); setFormData((prev) => ({ ...prev, position: '' })); }} style={linkButtonStyle}>← choose from the list</button>
                    )}
                  </div>
                </div>

                <div style={formGroupStyle}>
                  <label style={labelStyle}>Vacancy / Reference Number</label>
                  <input
                    type="text"
                    placeholder="Auto-generated if left blank (e.g. VAC-2026-001)"
                    style={inputStyle}
                    value={formData.vacancyNumber}
                    onChange={(e) => setFormData({ ...formData, vacancyNumber: e.target.value })}
                  />
                </div>
              </div>
            ) : (
              /* ============================================================== */
              /* STANDARD TEACHING / NON-TEACHING VACANCY (WITH DROPDOWNS)       */
              /* ============================================================== */
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  <div style={formGroupStyle}>
                    <label style={labelStyle}>Vacancy Type *</label>
                    <select style={selectStyle} value={formData.type} onChange={handleTypeChange}>
                      <option value="TEACHING">Teaching</option>
                      <option value="NON_TEACHING">Non-Teaching</option>
                      <option value="CUSTOM">Custom</option>
                    </select>
                  </div>

                  <div style={formGroupStyle}>
                    <label style={labelStyle}>Vacancy / Reference Number</label>
                    <input
                      type="text"
                      placeholder="Auto-generated if left blank (e.g. VAC-2026-001)"
                      style={inputStyle}
                      value={formData.vacancyNumber}
                      onChange={(e) => setFormData({ ...formData, vacancyNumber: e.target.value })}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px', marginTop: '12px' }}>
                  {/* School / Institute Dropdown */}
                  <div style={formGroupStyle}>
                    <label style={labelStyle}>School / Institute *</label>
                    <select style={selectStyle} value={formData.schoolId} onChange={handleSchoolChange}>
                      <option value="">-- Select School --</option>
                      {schools.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Department Dynamic Dropdown */}
                  <div style={formGroupStyle}>
                    <label style={labelStyle}>Department *</label>
                    <select style={selectStyle} value={formData.departmentId} onChange={handleDepartmentChange} disabled={!formData.schoolId}>
                      <option value="">-- Select Department --</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Position Dynamic Dropdown */}
                  <div style={formGroupStyle}>
                    <label style={labelStyle}>Position / Designation *</label>
                    {positions.length > 0 ? (
                      <select style={selectStyle} value={formData.positionId || formData.position} onChange={handlePositionChange}>
                        <option value="">-- Select Position --</option>
                        {positions.map((p) => (
                          <option key={p.id} value={p.id}>{p.title}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        placeholder="e.g. Assistant Professor – Computer Science"
                        style={inputStyle}
                        value={formData.position}
                        onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                      />
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SECTION 2: POSITION TERMS & SCHEDULE */}
          <div style={sectionBoxStyle}>
            <h4 style={sectionTitleStyle}>2. Employment Terms & Schedule</h4>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '16px' }}>
              <div style={formGroupStyle}>
                <label style={labelStyle}>Employment Type *</label>
                {formData.type === 'CUSTOM' ? (
                  <input
                    type="text"
                    required
                    placeholder="e.g. Visiting, Contract, Adjunct, Full Time"
                    style={inputStyle}
                    value={formData.employmentType}
                    onChange={(e) => setFormData({ ...formData, employmentType: e.target.value })}
                  />
                ) : (
                  <select style={selectStyle} value={formData.employmentType} onChange={(e) => setFormData({ ...formData, employmentType: e.target.value })}>
                    <option value="Full Time">Full Time</option>
                    <option value="Part Time">Part Time</option>
                    <option value="Contract">Contract</option>
                    <option value="Adjunct">Adjunct</option>
                  </select>
                )}
              </div>

              <div style={formGroupStyle}>
                <label style={labelStyle}>Number of Openings</label>
                <input
                  type="number"
                  min="1"
                  style={inputStyle}
                  value={formData.numPositions}
                  onChange={(e) => setFormData({ ...formData, numPositions: e.target.value })}
                />
              </div>

              <div style={formGroupStyle}>
                <label style={labelStyle}>Location</label>
                <input
                  type="text"
                  style={inputStyle}
                  value={formData.location}
                  onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                />
              </div>

              <div style={formGroupStyle}>
                <label style={labelStyle}>Salary / Pay Scale</label>
                <input
                  type="text"
                  placeholder="e.g. 7th Pay Commission Scale"
                  style={inputStyle}
                  value={formData.salaryScale}
                  onChange={(e) => setFormData({ ...formData, salaryScale: e.target.value })}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px', marginTop: '12px' }}>
              <div style={formGroupStyle}>
                <label style={labelStyle}>Application Opening Date *</label>
                <input
                  type="date"
                  required
                  style={inputStyle}
                  value={formData.openingDate}
                  onChange={(e) => setFormData({ ...formData, openingDate: e.target.value })}
                />
              </div>

              <div style={formGroupStyle}>
                <label style={labelStyle}>Application Deadline *</label>
                <input
                  type="date"
                  required
                  style={inputStyle}
                  value={formData.deadline}
                  onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
                />
              </div>

              <div style={formGroupStyle}>
                <label style={labelStyle}>Publication Status</label>
                <select style={selectStyle} value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })}>
                  <option value="DRAFT">Draft</option>
                  {formData.status === 'PENDING_APPROVAL' && <option value="PENDING_APPROVAL">Awaiting approval</option>}
                  <option value="PUBLISHED">{can('vacancies.approve') ? 'Published' : 'Published (needs approval)'}</option>
                  <option value="CLOSED">Closed</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </div>
            </div>

            {isEditMode && originalDeadline && formData.deadline !== originalDeadline && (
              <div style={{ ...formGroupStyle, marginTop: 12 }}>
                <label style={labelStyle}>Reason for changing the deadline *</label>
                <input type="text" style={inputStyle} value={formData.extensionReason} onChange={(e) => setFormData({ ...formData, extensionReason: e.target.value })} placeholder="Recorded in the vacancy history and audit log" />
                {!can('vacancies.approve') && <div style={{ fontSize: '0.78rem', color: '#b45309', marginTop: 4 }}>Only a Super Administrator can change the deadline of a live vacancy.</div>}
              </div>
            )}

            <div style={{ marginTop: 16 }}>
              <label style={labelStyle}>Posts reserved by category (optional)</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(90px, 1fr))', gap: 10 }}>
                {['UR', 'OBC', 'SC', 'ST', 'EWS', 'PwD'].map((cat) => (
                  <div key={cat}>
                    <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: 3 }}>{cat}</div>
                    <input
                      type="number" min="0" style={inputStyle}
                      value={formData.postsByCategory?.[cat] ?? ''}
                      onChange={(e) => setFormData({ ...formData, postsByCategory: { ...formData.postsByCategory, [cat]: e.target.value } })}
                    />
                  </div>
                ))}
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 6 }}>Used for the category-wise roster in Reports. The total must not exceed the number of openings.</div>
            </div>
          </div>

          {/* SECTION 3: QUALIFICATIONS, DESCRIPTION & ELIGIBILITY */}
          <div style={sectionBoxStyle}>
            <h4 style={sectionTitleStyle}>3. Candidate Requirements & Description</h4>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div style={formGroupStyle}>
                <label style={labelStyle}>Qualification *</label>
                <textarea
                  rows={3}
                  required
                  style={{ ...inputStyle, resize: 'vertical' }}
                  placeholder="Ph.D. in Computer Science or M.Tech with First Class..."
                  value={formData.qualification}
                  onChange={(e) => setFormData({ ...formData, qualification: e.target.value })}
                />
              </div>

              <div style={formGroupStyle}>
                <label style={labelStyle}>Experience *</label>
                <textarea
                  rows={3}
                  required
                  style={{ ...inputStyle, resize: 'vertical' }}
                  placeholder="Minimum 2 to 5 years teaching/industry research experience..."
                  value={formData.experience}
                  onChange={(e) => setFormData({ ...formData, experience: e.target.value })}
                />
              </div>
            </div>

            <div style={formGroupStyle}>
              <label style={labelStyle}>Skills & Competencies</label>
              <input
                type="text"
                placeholder="Python, Machine Learning, Web Technologies, Database Systems"
                style={inputStyle}
                value={formData.skills}
                onChange={(e) => setFormData({ ...formData, skills: e.target.value })}
              />
            </div>

            <div style={formGroupStyle}>
              <label style={labelStyle}>Job Description *</label>
              <textarea
                rows={4}
                required
                style={{ ...inputStyle, resize: 'vertical' }}
                placeholder="Detailed duties and responsibilities for this position..."
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginTop: '12px' }}>
              <div style={formGroupStyle}>
                <label style={labelStyle}>Eligibility Criteria</label>
                <textarea
                  rows={2}
                  style={{ ...inputStyle, resize: 'vertical' }}
                  placeholder="Ph.D. mandatory, NET/SET qualification preferred..."
                  value={formData.eligibilityCriteria}
                  onChange={(e) => setFormData({ ...formData, eligibilityCriteria: e.target.value })}
                />
              </div>

              <div style={formGroupStyle}>
                <label style={labelStyle}>Required Documents</label>
                <textarea
                  rows={2}
                  style={{ ...inputStyle, resize: 'vertical' }}
                  placeholder="CV/Resume, Educational Certificates, Experience Letters..."
                  value={formData.requiredDocuments}
                  onChange={(e) => setFormData({ ...formData, requiredDocuments: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* SECTION 4: RECRUITMENT POSTER CONFIGURATION */}
          <div style={sectionBoxStyle}>
            <h4 style={sectionTitleStyle}>4. Vacancy Advertisement Poster Configuration</h4>
            <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '-8px 0 16px 0' }}>
              Configure a dedicated recruitment poster image for this vacancy. If left blank, the portal will automatically generate a dynamic HTML/CSS advertisement poster from the vacancy details above.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', alignItems: 'start' }}>
              <div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Poster Image URL or Path</label>
                  <input
                    type="text"
                    placeholder="https://example.com/poster.png or /uploads/posters/vacancy-1.jpg"
                    style={inputStyle}
                    value={formData.posterUrl}
                    onChange={(e) => setFormData({ ...formData, posterUrl: e.target.value })}
                  />
                  <span style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '4px', display: 'block' }}>
                    Paste a direct image URL or select a local image file below.
                  </span>
                </div>

                <div style={{ ...formGroupStyle, marginTop: '16px' }}>
                  <label style={labelStyle}>Upload Poster Image File</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        try {
                          const compressed = await compressPosterImage(file);
                          if (compressed) {
                            setFormData((prev) => ({ ...prev, posterUrl: compressed }));
                          }
                        } catch (err) {
                          const reader = new FileReader();
                          reader.onloadend = () => {
                            setFormData((prev) => ({ ...prev, posterUrl: reader.result }));
                          };
                          reader.readAsDataURL(file);
                        }
                      }
                    }}
                    style={{ fontSize: '0.88rem', padding: '6px 0' }}
                  />
                </div>

                {formData.posterUrl && (
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, posterUrl: '' })}
                    style={{
                      marginTop: '12px',
                      backgroundColor: '#fef2f2',
                      color: '#b91c1c',
                      border: '1px solid #fecaca',
                      padding: '6px 14px',
                      borderRadius: '6px',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Clear Poster Image (Use Generated Template)
                  </button>
                )}
              </div>

              {/* Live Preview Box */}
              <div>
                <label style={labelStyle}>Poster Preview</label>
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '10px',
                    padding: '16px',
                    textAlign: 'center',
                    minHeight: '180px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  {formData.posterUrl ? (
                    <div>
                      <img
                        src={getMediaUrl(formData.posterUrl)}
                        alt="Poster Preview"
                        style={{ maxHeight: '220px', maxWidth: '100%', objectFit: 'contain', borderRadius: '6px' }}
                        onError={(e) => {
                          e.target.style.display = 'none';
                        }}
                      />
                      <div style={{ fontSize: '0.78rem', color: '#0f172a', fontWeight: 700, marginTop: '8px' }}>
                        Custom Poster Image Active
                      </div>
                    </div>
                  ) : (
                    <div style={{ color: '#94a3b8', fontSize: '0.85rem' }}>
                      <div style={{ fontSize: '1.8rem', marginBottom: '4px' }}>📜</div>
                      <strong>No Custom Poster Uploaded</strong>
                      <p style={{ margin: '4px 0 0', fontSize: '0.78rem' }}>
                        The portal will render the auto-generated recruitment poster template.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Action Bar */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px' }}>
            <button
              type="button"
              onClick={() => navigate('/admin/jobs')}
              style={cancelBtnStyle}
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={() => handleSubmit('DRAFT')}
              disabled={submitting}
              style={draftBtnStyle}
            >
              Save Draft
            </button>

            <button
              type="button"
              onClick={() => handleSubmit('PUBLISHED')}
              disabled={submitting}
              style={publishBtnStyle}
            >
              {submitting ? 'Publishing...' : 'Publish Vacancy'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const sectionBoxStyle = {
  backgroundColor: '#f8fafc',
  border: '1px solid #e2e8f0',
  borderRadius: '10px',
  padding: '20px',
  marginBottom: '20px'
};

const sectionTitleStyle = {
  fontSize: '0.95rem',
  color: '#0f3b46',
  fontWeight: 800,
  margin: '0 0 16px 0',
  borderBottom: '1px solid #cbd5e1',
  paddingBottom: '8px'
};

const formGroupStyle = {
  marginBottom: '12px'
};

const labelStyle = {
  display: 'block',
  fontSize: '0.8rem',
  fontWeight: 700,
  color: '#334155',
  marginBottom: '4px'
};

const inputStyle = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: '6px',
  border: '1px solid #cbd5e1',
  fontSize: '0.88rem',
  color: '#0f172a',
  backgroundColor: '#ffffff',
  boxSizing: 'border-box'
};

const selectStyle = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: '6px',
  border: '1px solid #cbd5e1',
  fontSize: '0.88rem',
  color: '#0f172a',
  backgroundColor: '#ffffff',
  boxSizing: 'border-box'
};

const draftBtnStyle = {
  padding: '10px 20px',
  borderRadius: '8px',
  border: '1px solid #cbd5e1',
  backgroundColor: '#ffffff',
  color: '#334155',
  fontWeight: 700,
  fontSize: '0.9rem',
  cursor: 'pointer'
};

const publishBtnStyle = {
  padding: '10px 24px',
  borderRadius: '8px',
  border: 'none',
  backgroundColor: '#0f172a',
  color: '#ffffff',
  fontWeight: 700,
  fontSize: '0.9rem',
  cursor: 'pointer'
};

const cancelBtnStyle = {
  padding: '10px 20px',
  borderRadius: '8px',
  border: 'none',
  backgroundColor: '#f1f5f9',
  color: '#64748b',
  fontWeight: 600,
  fontSize: '0.9rem',
  cursor: 'pointer'
};

export default AdminCreateJob;
