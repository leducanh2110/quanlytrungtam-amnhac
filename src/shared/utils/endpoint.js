module.exports = fn => async (req, res, next) => {
    try { await fn(req, res); } catch (error) {
        if (error.status) res.status(error.status);
        next(error);
    }
};
