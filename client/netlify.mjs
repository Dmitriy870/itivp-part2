import { writeFileSync } from 'node:fs';

const rawApiUrl = process.env.VITE_API_URL?.trim();
if (!rawApiUrl) {
  throw new Error('Set VITE_API_URL to the HTTPS origin of the Express API');
}

const apiUrl = new URL(rawApiUrl);
if (
  apiUrl.protocol !== 'https:' || apiUrl.username || apiUrl.password
  || apiUrl.search || apiUrl.hash || apiUrl.pathname !== '/'
) {
  throw new Error('VITE_API_URL must be the HTTPS origin of the Express API');
}

writeFileSync(new URL('./dist/_redirects', import.meta.url), [
  `/api/* ${apiUrl.origin}/:splat 200!`,
  '/* /index.html 200',
  '',
].join('\n'));
