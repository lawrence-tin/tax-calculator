
const pool = require('../db');

const logEvent = async (userId, eventType, details = {}) => {
  try {
    const query = `
      INSERT INTO audit_logs (user_id, event_type, details)
      VALUES ($1, $2, $3);
    `;
    await pool.query(query, [userId, eventType, details]);
  } catch (err) {
    console.error('Error logging audit event:', err.stack);
  }
};

module.exports = { logEvent };
