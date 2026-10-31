const express = require('express');
const router = express.Router();
const offerController = require('../controllers/offerController');
const { authenticate, requireApplicant } = require('../middleware/authMiddleware');

router.get('/my', authenticate, requireApplicant, offerController.myOffers);
router.post('/:id/respond', authenticate, requireApplicant, offerController.respond);
router.get('/:id/letter', authenticate, requireApplicant, offerController.myLetter);

module.exports = router;
