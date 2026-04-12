const express = require('express');
const router = express.Router();
const submissionController = require('../controllers/submissionController');
const { protect, teacherOrAdmin } = require('../middlewares/authMiddleware');
const { gradeRules, handleValidation } = require('../middlewares/validator');

// ================================================================
// BÀI NỘP ROUTES
// ================================================================

// Học viên xem bài nộp của mình (phải đặt TRƯỚC /:id)
// GET /api/submissions/my
router.get('/my', protect, submissionController.getMySubmissions);

// Xem bài nộp theo bài tập (GV/Admin)
// GET /api/submissions/assignment/:assignmentId
router.get('/assignment/:assignmentId', protect, teacherOrAdmin, submissionController.getSubmissionsByAssignment);

// Nộp bài (Student)
// POST /api/submissions
router.post('/', protect, submissionController.submitAssignment);

// Học viên sửa bài nộp
// PUT /api/submissions/:id
router.put('/:id', protect, submissionController.updateSubmission);

// Chấm điểm (GV/Admin)
// PUT /api/submissions/:id/grade
router.put('/:id/grade', protect, teacherOrAdmin, gradeRules, handleValidation, submissionController.gradeSubmission);

module.exports = router;
