const fs = require('node:fs');
const { randomBytes } = require('node:crypto');

const destination = '/run/coursework/.env.production';
if (fs.existsSync(destination)) {
  console.log('Existing coursework environment preserved.');
} else {
  const secret = () => randomBytes(32).toString('hex');
  const values = {
    POSTGRES_PASSWORD: secret(),
    JWT_ACCESS_SECRET: secret(),
    JWT_REFRESH_SECRET: secret(),
    ADMIN_EMAIL: 'admin-coursework@example.com',
    ADMIN_PASSWORD: secret(),
    MODERATOR_EMAIL: 'teacher-coursework@example.com',
    MODERATOR_PASSWORD: secret(),
  };
  fs.writeFileSync(destination, Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n') + '\n', {
    mode: 0o600, flag: 'wx',
  });
  console.log('Independent coursework credentials generated; values are not logged.');
}
