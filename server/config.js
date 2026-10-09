function booleanValue(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function integerValue(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

export function buildConfig(env = process.env) {
  const railway = Boolean(env.RAILWAY_ENVIRONMENT_ID || env.RAILWAY_SERVICE_ID);
  const production = railway || env.NODE_ENV === 'production';
  const sessionSecret = env.SESSION_SECRET || (production ? '' : 'downmiusik-local-development-secret-only');
  if (production && sessionSecret.length < 32) throw new Error('SESSION_SECRET es obligatorio en producción y debe tener al menos 32 caracteres.');
  return {
    railway, production, sessionSecret,
    playlistsEnabled: booleanValue(env.ENABLE_PLAYLISTS, !production),
    host: env.HOST || (railway ? '0.0.0.0' : '127.0.0.1'),
    port: integerValue(env.PORT, 4174, 1, 65535),
    maxDurationSeconds: integerValue(env.MAX_VIDEO_DURATION_MINUTES, production ? 20 : 180, 1, 720) * 60,
    maxFileSize: /^\d+[KMG]$/i.test(env.MAX_FILE_SIZE || '') ? env.MAX_FILE_SIZE.toUpperCase() : production ? '350M' : '750M',
    maxQueueSize: integerValue(env.MAX_QUEUE_SIZE, production ? 3 : 5, 1, 20),
    jobTtlMs: integerValue(env.JOB_TTL_MINUTES, production ? 15 : 360, 5, 1440) * 60_000
  };
}
