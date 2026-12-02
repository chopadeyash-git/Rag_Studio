/**
 * Minimal leveled logger.
 *
 * Not a replacement for a full logging library (winston/pino) — that's a
 * Phase 17 (production readiness) concern. This just gives every log line
 * a consistent timestamp + level prefix instead of raw console.log/error
 * calls scattered across controllers and services, so logs are readable
 * and greppable today without adding a new dependency.
 */

const timestamp = () => new Date().toISOString();

const logger = {
  info: (message, meta) => {
    console.log(`[${timestamp()}] INFO: ${message}`, meta !== undefined ? meta : '');
  },
  warn: (message, meta) => {
    console.warn(`[${timestamp()}] WARN: ${message}`, meta !== undefined ? meta : '');
  },
  error: (message, meta) => {
    console.error(`[${timestamp()}] ERROR: ${message}`, meta !== undefined ? meta : '');
  },
};

module.exports = logger;
