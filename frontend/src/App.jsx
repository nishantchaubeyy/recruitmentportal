import React, { useContext } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import AuthProvider, { AuthContext } from './context/AuthContext';
import Header from './components/Header';
import Footer from './components/Footer';
import AdminLayout from './components/AdminLayout';
import ScrollToTop from './components/ScrollToTop';
import LaunchCeremony from './components/LaunchCeremony';

// Public Pages
import Home from './pages/Home';
import TeachingPositions from './pages/TeachingPositions';
import NonTeachingPositions from './pages/NonTeachingPositions';
import JobDetails from './pages/JobDetails';
import Login from './pages/Login';
import Register from './pages/Register';
import Advertisments from './pages/Advertisments';


// Applicant Pages
import ApplicantDashboard from './pages/ApplicantDashboard';
import ApplicationForm from './pages/ApplicationForm';
import ApplicantApplicationDetails from './pages/ApplicantApplicationDetails';
import ApplicationSuccess from './pages/ApplicationSuccess';
import ApplicantDocuments from './pages/ApplicantDocuments';

// Admin & Committee Pages
import AdminLogin from './pages/AdminLogin';
import AdminDashboard from './pages/AdminDashboard';
import AdminJobs from './pages/AdminJobs';
import AdminCreateJob from './pages/AdminCreateJob';
import AdminJobDetails from './pages/AdminJobDetails';
import AdminApplications from './pages/AdminApplications';
import AdminReviewApplication from './pages/AdminReviewApplication';
import AdminInterviews from './pages/AdminInterviews';
import AdminDocumentVerification from './pages/AdminDocumentVerification';
import AdminUsers from './pages/AdminUsers';
import AdminAuditLogs from './pages/AdminAuditLogs';
import AdminReports from './pages/AdminReports';
import AdminInterestedApplicants from './pages/AdminInterestedApplicants';
import AdminSchools from './pages/AdminSchools';
import AdminInterviewPanels from './pages/AdminInterviewPanels';
import AdminProfile from './pages/AdminProfile';
import AdminOffers from './pages/AdminOffers';
import AdminTalentPool from './pages/AdminTalentPool';
import AdminRubrics from './pages/AdminRubrics';
import ChangePassword from './pages/ChangePassword';
import AdminEvaluations from './pages/AdminEvaluations';
import AdminEmailTemplates from './pages/AdminEmailTemplates';
import ForgotPassword from './pages/ForgotPassword';

import CommitteeDashboard from './pages/CommitteeDashboard';

/**
 * Route protector for Applicants.
 */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error('Portal ErrorBoundary caught an error:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ maxWidth: '860px', margin: '40px auto', padding: '30px', background: '#ffffff', borderRadius: '12px', border: '1px solid #fee2e2', textAlign: 'center' }}>
          <h3 style={{ color: '#991b1b', margin: '0 0 10px 0', fontSize: '1.25rem', fontWeight: 800 }}>Portal Dashboard Update</h3>
          <p style={{ color: '#4b5563', fontSize: '0.9rem', marginBottom: '20px' }}>
            We encountered a temporary display issue loading this section.
          </p>
          <button
            onClick={() => { this.setState({ hasError: false }); window.location.reload(); }}
            style={{ backgroundColor: '#078052', color: '#ffffff', border: 'none', padding: '10px 22px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer', fontSize: '0.88rem' }}
          >
            Reload Dashboard
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function ApplicantRoute({ children }) {
  const { user, loading } = useContext(AuthContext);
  const location = useLocation();
  if (loading) return <div className="container"><p>Verifying authentication...</p></div>;
  if (!user || user.role !== 'APPLICANT') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  return (
    <>
      <Header />
      <main style={{ minHeight: '80vh', paddingBottom: '24px' }}>
        <ErrorBoundary>
          {children}
        </ErrorBoundary>
      </main>
      <Footer />
    </>
  );
}


/**
 * Route protector & layout wrapper for Admins & Committee Members.
 */
function AdminRoute({ children, allowedRoles, permission }) {
  const { user, loading, can } = useContext(AuthContext);
  const location = useLocation();
  if (loading) return <div className="container"><p>Verifying session...</p></div>;
  
  const adminRoles = ['ADMIN', 'SUPER_ADMIN', 'HR_ADMIN', 'HR_USER', 'COMMITTEE_MEMBER'];
  if (!user || !adminRoles.includes(user.role)) {
    return <Navigate to="/admin/login" replace />;
  }

  // A temporary password or a missing mandatory 2FA enrolment blocks everything except the account page
  // (the server refuses other requests too).
  if ((user.mustChangePassword || (user.twoFactorRequired && !user.totpEnabled)) && !location.pathname.startsWith('/admin/profile')) {
    return <Navigate to="/admin/profile?setup=1" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role) && user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN') {
    return <Navigate to="/admin/dashboard" replace />;
  }

  // Permission-based guard: send people to the first page their role actually has.
  if (permission && !can(permission)) {
    return <Navigate to={user.role === 'COMMITTEE_MEMBER' ? '/committee/dashboard' : '/admin/dashboard'} replace />;
  }

  return <AdminLayout>{children}</AdminLayout>;
}

/**
 * Public Layout Wrapper with Top Header and Footer
 */
function PublicLayout({ children }) {
  const { user } = useContext(AuthContext);
  const location = useLocation();
  // A signed-in applicant on a temporary password can only change it.
  if (user?.role === 'APPLICANT' && user.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  return (
    <>
      <Header />
      <main style={{ minHeight: '80vh', paddingBottom: '40px' }}>{children}</main>
      <Footer />
    </>
  );
}

function App() {
  return (
    <AuthProvider>
      <LaunchCeremony />
      <Router basename="/recruitment">
        <ScrollToTop />
        <Routes>
          {/* Public Routes - Direct Apply Without Login */}
          <Route path="/" element={<PublicLayout><Home /></PublicLayout>} />
          <Route path="/apply" element={<PublicLayout><ApplicationForm /></PublicLayout>} />
          <Route path="/apply/:jobId" element={<PublicLayout><ApplicationForm /></PublicLayout>} />
          <Route path="/teaching" element={<PublicLayout><TeachingPositions /></PublicLayout>} />
          <Route path="/non-teaching" element={<PublicLayout><NonTeachingPositions /></PublicLayout>} />

          <Route path="/advertisments" element={<PublicLayout><Advertisments /></PublicLayout>} />
          <Route path="/advertisements" element={<Navigate to="/advertisments" replace />} />
          <Route path="/jobs/:id" element={<PublicLayout><JobDetails /></PublicLayout>} />
          <Route path="/login" element={<PublicLayout><Login /></PublicLayout>} />
          <Route path="/change-password" element={<PublicLayout><ChangePassword /></PublicLayout>} />
          <Route path="/register" element={<Navigate to="/login" state={{ message: 'Account creation occurs automatically when you submit a job application. Please log in with the credentials sent to your email.' }} replace />} />
          <Route path="/track" element={<Navigate to="/" replace />} />
          <Route path="/track-application" element={<Navigate to="/" replace />} />
          <Route path="/application-tracking" element={<Navigate to="/" replace />} />

          {/* Admin Login (Standalone) */}
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/forgot-password" element={<PublicLayout><ForgotPassword /></PublicLayout>} />

          {/* Applicant Protected Routes */}
          <Route 
            path="/applicant/dashboard" 
            element={
              <ApplicantRoute>
                <ApplicantDashboard />
              </ApplicantRoute>
            } 
          />
          <Route 
            path="/my-applications" 
            element={
              <ApplicantRoute>
                <ApplicantDashboard />
              </ApplicantRoute>
            } 
          />
          <Route 
            path="/applicant/documents" 
            element={
              <ApplicantRoute>
                <ApplicantDocuments />
              </ApplicantRoute>
            } 
          />
          <Route 
            path="/my-documents" 
            element={
              <ApplicantRoute>
                <ApplicantDocuments />
              </ApplicantRoute>
            } 
          />
          <Route 
            path="/applicant/apply/:jobId" 
            element={
              <PublicLayout>
                <ApplicationForm />
              </PublicLayout>
            } 
          />
          <Route 
            path="/applicant/applications/:id" 
            element={
              <ApplicantRoute>
                <ApplicantApplicationDetails />
              </ApplicantRoute>
            } 
          />
          <Route 
            path="/my-applications/:id" 
            element={
              <ApplicantRoute>
                <ApplicantApplicationDetails />
              </ApplicantRoute>
            } 
          />
          <Route path="/applicant/applications/success" element={<PublicLayout><ApplicationSuccess /></PublicLayout>} />
          <Route path="/applicant/applications/:id/success" element={<PublicLayout><ApplicationSuccess /></PublicLayout>} />
          <Route path="/apply/success-interest" element={<PublicLayout><ApplicationSuccess /></PublicLayout>} />

          {/* Admin & Committee Protected Routes (with Left Admin Sidebar Layout) */}
          <Route 
            path="/admin/dashboard" 
            element={
              <AdminRoute permission="dashboard.view">
                <AdminDashboard />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/jobs" 
            element={
              <AdminRoute permission="vacancies.view">
                <AdminJobs />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/schools" 
            element={
              <AdminRoute permission="vacancies.view">
                <AdminSchools />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/jobs/create" 
            element={
              <AdminRoute permission="vacancies.manage">
                <AdminCreateJob />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/jobs/edit/:id" 
            element={
              <AdminRoute permission="vacancies.manage">
                <AdminCreateJob />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/jobs/:id" 
            element={
              <AdminRoute permission="vacancies.view">
                <AdminJobDetails />
              </AdminRoute>
            } 
          />

          <Route 
            path="/admin/vacancy-interests" 
            element={
              <AdminRoute permission="interests.view">
                <AdminInterestedApplicants />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/applications" 
            element={
              <AdminRoute permission="applications.view">
                <AdminApplications />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/applications/:id" 
            element={
              <AdminRoute permission="applications.view">
                <AdminReviewApplication />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/interview-panels" 
            element={
              <AdminRoute permission="panels.manage">
                <AdminInterviewPanels />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/documents" 
            element={
              <AdminRoute permission="documents.verify">
                <AdminDocumentVerification />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/interviews" 
            element={
              <AdminRoute permission="interviews.manage">
                <AdminInterviews />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/users" 
            element={
              <AdminRoute permission="users.view">
                <AdminUsers />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/audit-logs" 
            element={
              <AdminRoute permission="audit.view">
                <AdminAuditLogs />
              </AdminRoute>
            } 
          />
          <Route 
            path="/admin/reports" 
            element={
              <AdminRoute permission="reports.view">
                <AdminReports />
              </AdminRoute>
            } 
          />
          <Route path="/admin/profile" element={<AdminRoute><AdminProfile /></AdminRoute>} />
          <Route path="/admin/offers" element={<AdminRoute permission="offers.manage"><AdminOffers /></AdminRoute>} />
          <Route path="/admin/talent-pool" element={<AdminRoute permission="talent.manage"><AdminTalentPool /></AdminRoute>} />
          <Route path="/admin/evaluations" element={<AdminRoute permission="interviews.manage"><AdminEvaluations /></AdminRoute>} />
          <Route path="/admin/rubrics" element={<AdminRoute permission="rubrics.manage"><AdminRubrics /></AdminRoute>} />
          <Route path="/admin/email-templates" element={<AdminRoute permission="templates.manage"><AdminEmailTemplates /></AdminRoute>} />
          <Route 
            path="/committee/dashboard" 
            element={
              <AdminRoute allowedRoles={['COMMITTEE_MEMBER', 'SUPER_ADMIN', 'HR_ADMIN', 'ADMIN']}>
                <CommitteeDashboard />
              </AdminRoute>
            } 
          />

          {/* Fallback Catch-All */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
