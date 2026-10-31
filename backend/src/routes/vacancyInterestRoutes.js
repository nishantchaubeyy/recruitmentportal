const express = require('express');
const router = express.Router();
const vacancyInterestController = require('../controllers/vacancyInterestController');
const { authenticateToken, requirePermission } = require('../middleware/authMiddleware');

// Public interest registration endpoint
router.post('/public/vacancy-interest', vacancyInterestController.createVacancyInterest);

// Admin interest management endpoints
router.get('/admin/vacancy-interests', authenticateToken, requirePermission('interests.view'), vacancyInterestController.getVacancyInterests);
router.post('/admin/vacancies/:id/notify-interested', authenticateToken, requirePermission('interests.view'), vacancyInterestController.notifyInterestedApplicantsForVacancy);

module.exports = router;
