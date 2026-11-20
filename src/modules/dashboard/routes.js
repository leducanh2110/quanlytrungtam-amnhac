const router = require('express').Router();
const { query } = require('express-validator');
const { protect, adminOnly } = require('../auth/middleware.js');
const { handleValidation } = require('../../middlewares/validator.js');
const controller = require('./controller.js');

router.get('/', protect, adminOnly,
    query('year').optional().isString().bail().matches(/^\d{4}$/).bail().isInt({ min: 2000, max: 2100 }),
    handleValidation, controller.get);
module.exports = router;
