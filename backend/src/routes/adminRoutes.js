const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const auditController = require('../controllers/auditController');
const panelController = require('../controllers/panelController');
const interviewController = require('../controllers/interviewController');
const applicationController = require('../controllers/applicationController');
const candidateController = require('../controllers/candidateController');
const rubricController = require('../controllers/rubricController');
const offerController = require('../controllers/offerController');
const talentController = require('../controllers/talentController');
const templateController = require('../controllers/templateController');
const { authenticate, authorize, requireAdmin, requireSuperAdmin, requirePermission } = require('../middleware/authMiddleware');
const { getEmailProviderStatus } = require('../services/emailService');

const adminOnly = authorize('SUPER_ADMIN', 'HR_ADMIN', 'ADMIN');

// Is outgoing e-mail configured on this server? (HR screens warn when it is not)
router.get('/email/status', authenticate, requireAdmin, (req, res) => res.json(getEmailProviderStatus()));

// Role-based access control: staff accounts, roles and the permission matrix
router.get('/rbac/roles', authenticate, requirePermission('users.view'), userController.getRoleCatalog);
router.get('/users', authenticate, requirePermission('users.view'), userController.getAllUsers);
router.get('/users/:id/activity', authenticate, requirePermission('users.view'), userController.getUserActivity);
router.post('/users', authenticate, requirePermission('users.manage'), userController.createUser);
router.put('/users/:id', authenticate, requirePermission('users.manage'), userController.updateUser);
router.patch('/users/:id/status', authenticate, requirePermission('users.manage'), userController.updateUserStatus);
router.patch('/users/:id/role', authenticate, requirePermission('users.manage'), userController.updateUserRole);
router.delete('/users/:id', authenticate, requirePermission('users.manage'), userController.deleteUser);
router.post('/users/:id/reset-2fa', authenticate, requirePermission('users.manage'), userController.resetUserTwoFactor);
router.post('/users/:id/reset-password', authenticate, requirePermission('users.manage'), userController.resetUserPassword);

// System Audit Logs (Super Admin & HR Admin)
router.get('/audit-logs', authenticate, requirePermission('audit.view'), auditController.getAuditLogs);
router.get('/audit-logs/summary', authenticate, requirePermission('audit.view'), auditController.getAuditSummary);
router.get('/audit-logs/facets', authenticate, requirePermission('audit.view'), auditController.getAuditFacets);
router.get('/audit-logs/shipping', authenticate, requirePermission('audit.view'), (req, res) => res.json(require('../services/auditShipper').status()));
router.get('/audit-logs/export', authenticate, requirePermission('audit.view'), auditController.exportAuditLogs);
router.get('/audit-logs/bundle', authenticate, requirePermission('audit.view'), auditController.downloadBundle);
router.get('/audit-logs/verify', authenticate, requirePermission('audit.view'), auditController.verifyAuditLog);
// CSV exports are built in the browser; this records who exported what.
router.post('/events/export', authenticate, requireAdmin, auditController.recordExport);

// Permanent removal of a candidate and all their data (super administrators only; see candidateController)
router.get('/candidates/:id/deletion-preview', authenticate, requirePermission('candidates.delete'), candidateController.previewDeletion);
router.delete('/candidates/:id', authenticate, requirePermission('candidates.delete'), candidateController.deleteCandidate);

// Applications Screening endpoint
router.get('/applications', authenticate, requirePermission('applications.view'), applicationController.getAllApplications);

// Interview Panels Management (Feature 1)
router.get('/panels', authenticate, requirePermission('interviews.view', 'panels.manage'), panelController.getAllPanels);
router.get('/panels/:id', authenticate, requirePermission('interviews.view', 'panels.manage'), panelController.getPanelById);
router.post('/panels', authenticate, requirePermission('panels.manage'), panelController.createPanel);
router.put('/panels/:id', authenticate, requirePermission('panels.manage'), panelController.updatePanel);
router.post('/panels/:id/members', authenticate, requirePermission('panels.manage'), panelController.addPanelMember);
router.put('/panels/members/:memberId', authenticate, requirePermission('panels.manage'), panelController.updatePanelMember);
router.patch('/panels/members/:memberId/toggle-status', authenticate, requirePermission('panels.manage'), panelController.togglePanelMemberStatus);
router.post('/panels/members/:memberId/send-login', authenticate, requirePermission('panels.manage'), panelController.sendPanelMemberLogin);
router.delete('/panels/members/:memberId', authenticate, requirePermission('panels.manage'), panelController.deletePanelMember);

// Offers and onboarding
router.get('/offers', authenticate, requirePermission('offers.manage'), offerController.listOffers);
router.post('/offers', authenticate, requirePermission('offers.manage'), offerController.createOffer);
router.patch('/offers/:id', authenticate, requirePermission('offers.manage'), offerController.updateOffer);
router.post('/offers/:id/resend', authenticate, requirePermission('offers.manage'), offerController.resendOffer);
router.get('/offers/:id/letter', authenticate, requirePermission('offers.manage'), offerController.downloadLetter);

// Talent pool
router.get('/talent-pool', authenticate, requirePermission('talent.manage'), talentController.searchPool);
router.get('/talent-pool/matches/:jobId', authenticate, requirePermission('talent.manage'), talentController.matchesForVacancy);
router.post('/talent-pool/invite', authenticate, requirePermission('talent.manage'), talentController.invite);
router.put('/talent-pool/:applicantId', authenticate, requirePermission('talent.manage'), talentController.saveNote);

// E-mail templates
router.get('/email-templates', authenticate, requirePermission('templates.manage'), templateController.listTemplates);
router.put('/email-templates/:key', authenticate, requirePermission('templates.manage'), templateController.saveTemplate);
router.delete('/email-templates/:key', authenticate, requirePermission('templates.manage'), templateController.resetTemplate);
router.post('/email-templates/:key/test', authenticate, requirePermission('templates.manage'), templateController.testTemplate);

// Interview scoring rubrics
router.get('/rubrics', authenticate, requirePermission('rubrics.manage', 'interviews.view'), rubricController.listRubrics);
router.post('/rubrics', authenticate, requirePermission('rubrics.manage'), rubricController.createRubric);
router.put('/rubrics/:id', authenticate, requirePermission('rubrics.manage'), rubricController.updateRubric);
router.delete('/rubrics/:id', authenticate, requirePermission('rubrics.manage'), rubricController.deleteRubric);

// Schedule Interview from Applications with Panel & Zoom
router.post('/interviews/schedule-panel', authenticate, requirePermission('interviews.manage'), interviewController.scheduleInterviewWithPanel);

module.exports = router;

