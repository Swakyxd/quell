const crypto = require('crypto');

/**
 * Identity of an alert for deduplication: the sender's dedupKey if given, otherwise a hash of
 * service + normalised title + severity. Same fingerprint (on the same service) = same incident.
 */
function fingerprint({ serviceId, title, severity, dedupKey }) {
  if (dedupKey) return `key:${dedupKey}`;
  const normalised = title.trim().toLowerCase().replace(/\s+/g, ' ');
  return crypto.createHash('sha256').update(`${serviceId}|${normalised}|${severity}`).digest('hex');
}

module.exports = fingerprint;
