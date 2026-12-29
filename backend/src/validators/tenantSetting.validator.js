const { body } = require('express-validator');

const upsertTenantSettingValidator = [
  body('currency').optional().trim().notEmpty().withMessage('Currency cannot be empty.'),
  body('timezone').optional().trim().notEmpty().withMessage('Timezone cannot be empty.'),
  body('dateFormat').optional().trim().notEmpty().withMessage('Date format cannot be empty.'),
  body('invoicePrefix').optional().trim().notEmpty().withMessage('Invoice prefix cannot be empty.'),
  body('gstEnabled').optional().isBoolean().withMessage('gstEnabled must be a boolean.'),
  body('invoiceTerms').optional().isString()
];

module.exports = {
  upsertTenantSettingValidator
};
