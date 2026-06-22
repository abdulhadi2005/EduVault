const { validationResult, matchedData } = require('express-validator');

function validate(rules) {
  return [
    ...rules,
    (req, res, next) => {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          message: 'Validation failed.',
          errors: errors.array().map((error) => ({
            field: error.path,
            message: error.msg,
          })),
        });
      }

      req.validated = matchedData(req, {
        locations: ['body', 'params', 'query'],
        includeOptionals: true,
      });
      next();
    },
  ];
}

module.exports = validate;
