const Counter = require('../models/Counter');

/**
 * Atomically generates a monotonic, race-condition immune sequential reference number.
 * Concurrency-safe across multiple concurrent Node.js processes and worker threads.
 *
 * @param {string} prefix - e.g. 'DWH', 'CMP', 'BRK', 'INT', 'TXN', 'RCP', 'WCR', 'FRT'
 * @param {number} padLength - number of digits (default: 4)
 * @param {number} year - optional year (default: current year)
 * @param {object} [fallbackModel] - optional Mongoose model to sync initial count
 * @returns {Promise<string>} Formatted reference number, e.g. 'DWH-2026-0001'
 */
async function getNextSequence(prefix, padLength = 4, year = new Date().getFullYear(), fallbackModel = null) {
  const sequenceKey = `${prefix}-${year}`;

  let counter = await Counter.findById(sequenceKey);
  if (!counter) {
    let initialCount = 0;
    if (fallbackModel) {
      try {
        initialCount = await fallbackModel.countDocuments();
      } catch (err) {
        initialCount = 0;
      }
    }
    try {
      counter = await Counter.create({ _id: sequenceKey, seq: initialCount });
    } catch (err) {
      // If concurrent request created the document, safely fetch it
      counter = await Counter.findById(sequenceKey);
    }
  }

  const updated = await Counter.findByIdAndUpdate(
    sequenceKey,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  return `${prefix}-${year}-${String(updated.seq).padStart(padLength, '0')}`;
}

module.exports = { getNextSequence };
