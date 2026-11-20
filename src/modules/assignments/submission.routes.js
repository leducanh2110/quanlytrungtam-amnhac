const express = require('express');
const router = express.Router();
const submissionController = require('./submission.controller.js');
const { protect, teacherOrAdmin, studentOnly } = require('../auth/middleware.js');
const { gradeRules, handleValidation } = require('../../middlewares/validator.js');

// ================================================================
// BÀI NỘP ROUTES
// ================================================================

// Học viên xem bài nộp của mình (phải đặt TRƯỚC /:id)
// GET /api/submissions/my
router.get('/my', protect, studentOnly, submissionController.getMySubmissions);

// Xem bài nộp theo bài tập (GV/Admin)
// GET /api/submissions/assignment/:assignmentId
router.get('/assignment/:assignmentId', protect, teacherOrAdmin, submissionController.getSubmissionsByAssignment);

// Nộp bài (Student)
// POST /api/submissions
router.post('/', protect, studentOnly, submissionController.submitAssignment);

// Học viên sửa bài nộp
// PUT /api/submissions/:id
router.put('/:id', protect, studentOnly, submissionController.updateSubmission);

// Chấm điểm (GV/Admin)
// PUT /api/submissions/:id/grade
router.put('/:id/grade', protect, teacherOrAdmin, gradeRules, handleValidation, submissionController.gradeSubmission);

module.exports = router;
