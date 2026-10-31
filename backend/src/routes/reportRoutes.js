const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');
const { authenticate, requirePermission } = require('../middleware/authMiddleware');

router.get('/', authenticate, requirePermission('reports.view'), reportController.getRecruitmentReport);
router.get('/analytics', authenticate, requirePermission('reports.view'), reportController.getAnalytics);
router.get('/reservations', authenticate, requirePermission('reports.view'), reportController.getReservations);
router.get('/summary', authenticate, requirePermission('dashboard.view'), reportController.getSummary);
router.get('/preview', authenticate, requirePermission('reports.schedule'), reportController.previewReport);
router.get('/schedules', authenticate, requirePermission('reports.schedule'), reportController.listSchedules);
router.post('/schedules', authenticate, requirePermission('reports.schedule'), reportController.createSchedule);
router.put('/schedules/:id', authenticate, requirePermission('reports.schedule'), reportController.updateSchedule);
router.delete('/schedules/:id', authenticate, requirePermission('reports.schedule'), reportController.deleteSchedule);
router.post('/schedules/:id/run', authenticate, requirePermission('reports.schedule'), reportController.runScheduleNow);

module.exports = router;
