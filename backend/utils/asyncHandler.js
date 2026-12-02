/**
 * Wraps an async Express route handler so any rejected promise is passed
 * to next(error) automatically. Removes the repetitive
 *   try { ... } catch (error) { next(error); }
 * boilerplate that was duplicated in every controller function.
 *
 * Usage:
 *   const getDocuments = asyncHandler(async (req, res) => { ... });
 */
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = asyncHandler;
