const express = require('express');
const router = express.Router();
const jobController = require('../controllers/jobController');
const { authenticateToken, requirePermission } = require('../middleware/authMiddleware');
const { imageUpload } = require('../middleware/uploadMiddleware');

// ==========================================
// PUBLIC VACANCY & STRUCTURE ENDPOINTS
// ==========================================
router.get('/public/vacancies', jobController.getPublicVacancies);
router.get('/public/vacancies/:id', jobController.getPublicVacancyById);

router.get('/public/schools', jobController.getSchools);
router.get('/public/schools/:id/departments', jobController.getSchoolDepartments);
router.get('/public/departments/:id/positions', jobController.getDepartmentPositions);
router.get('/public/academic-structure', jobController.getAcademicStructure);

// ==========================================
// ADMIN VACANCY & STRUCTURE MANAGEMENT ENDPOINTS
// ==========================================
router.get('/admin/vacancies', authenticateToken, requirePermission('vacancies.view'), jobController.getAllJobs);
router.post('/admin/vacancies', authenticateToken, requirePermission('vacancies.manage'), jobController.createJob);
router.get('/admin/vacancies/:id', authenticateToken, requirePermission('vacancies.view'), jobController.getJobById);
router.put('/admin/vacancies/:id', authenticateToken, requirePermission('vacancies.manage'), jobController.updateJob);
router.post('/admin/vacancies/:id/submit-approval', authenticateToken, requirePermission('vacancies.manage'), jobController.submitForApproval);
router.post('/admin/vacancies/:id/approve', authenticateToken, requirePermission('vacancies.approve'), jobController.approveVacancy);
router.post('/admin/vacancies/:id/reject', authenticateToken, requirePermission('vacancies.approve'), jobController.rejectVacancy);
router.post('/admin/vacancies/:id/extend-deadline', authenticateToken, requirePermission('vacancies.approve'), jobController.extendDeadline);
router.patch('/admin/vacancies/:id/status', authenticateToken, requirePermission('vacancies.manage'), jobController.updateJobStatus);

// Admin School & Poster Endpoints
router.get('/admin/schools', authenticateToken, requirePermission('vacancies.view'), jobController.getSchools);
router.put('/admin/schools/:id', authenticateToken, requirePermission('advertisements.manage'), jobController.updateSchool);
router.post('/admin/schools/:id/poster', authenticateToken, requirePermission('advertisements.manage'), imageUpload.single('poster'), jobController.uploadSchoolPoster);
router.delete('/admin/schools/:id/poster', authenticateToken, requirePermission('advertisements.manage'), jobController.deleteSchoolPoster);
router.get('/admin/schools/:id/departments', authenticateToken, requirePermission('vacancies.view'), jobController.getSchoolDepartments);
router.get('/admin/departments/:id/positions', authenticateToken, requirePermission('vacancies.view'), jobController.getDepartmentPositions);

// Public jobs aliases (explicit prefix to avoid greedy catch-all routing).
router.get('/jobs', jobController.getPublicVacancies);
router.get('/jobs/:id', jobController.getPublicVacancyById);

module.exports = router;

