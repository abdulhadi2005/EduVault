const localStorage = require('./localStorage');

function getStorage() {
  return localStorage;
}

module.exports = { getStorage };
