const router = require('express').Router();
const controller = require('./category.controller.js');
const { protect, adminOnly } = require('../auth/middleware.js');
const { categoryRules, mongoIdParam, handleValidation } = require('../../middlewares/validator.js');

router.get('/', controller.getAll);
router.post('/', protect, adminOnly, categoryRules(), handleValidation, controller.create);
router.put('/:id', protect, adminOnly, mongoIdParam(), categoryRules(true), handleValidation, controller.update);
router.delete('/:id', protect, adminOnly, mongoIdParam(), handleValidation, controller.delete);

module.exports = router;
