function validateEnvironment() {
  const required = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(`Не заданы обязательные переменные окружения: ${missing.join(', ')}`);
  }

  for (const name of required) {
    if (process.env[name].length < 32) {
      throw new Error(`${name} должен содержать не менее 32 символов`);
    }
  }

  if (process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_ACCESS_SECRET и JWT_REFRESH_SECRET должны отличаться');
  }
  if (process.env.PUBLIC_WEB_URL) {
    const url = new URL(process.env.PUBLIC_WEB_URL);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
      || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('PUBLIC_WEB_URL должен быть HTTP(S)-origin без пути, параметров и пароля');
    }
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
      throw new Error('Для production в PUBLIC_WEB_URL требуется HTTPS');
    }
  }
}

module.exports = { validateEnvironment };

