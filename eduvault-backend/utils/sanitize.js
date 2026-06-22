const sanitizeHtml = require('sanitize-html');

function clean(value) {
  if (typeof value !== 'string') return value;
  return sanitizeHtml(value.trim(), { allowedTags: [], allowedAttributes: {} });
}

function cleanObject(source, fields) {
  const out = { ...source };
  fields.forEach((field) => {
    if (Object.prototype.hasOwnProperty.call(out, field)) {
      out[field] = clean(out[field]);
    }
  });
  return out;
}

module.exports = { clean, cleanObject };
