const router = require('express').Router();
const { body } = require('express-validator');
const { protect, studentOnly } = require('../auth/middleware.js');
const { mongoIdParam, handleValidation } = require('../../middlewares/validator.js');
const controller = require('./progress.controller.js');
router.use(protect, studentOnly);
router.get('/', controller.getAllProgress);
router.get('/:enrollmentId', mongoIdParam('enrollmentId'), handleValidation, controller.getProgress);
for (const [path, handler] of [['complete', controller.markComplete], ['uncomplete', controller.markIncomplete]]) {
    router.post(`/:enrollmentId/${path}`, mongoIdParam('enrollmentId'), body('lessonId').isString().bail().isMongoId(), handleValidation, handler);
}
module.exports = router;
