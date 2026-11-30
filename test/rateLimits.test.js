const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const createRateLimits = require('../src/presentation/http/middleware/rateLimits');

test('readiness probes do not consume the API quota and remain rate-limited', async () => {
  const previousLimit = process.env.GLOBAL_RATE_LIMIT;
  process.env.GLOBAL_RATE_LIMIT = '1';
  const limits = createRateLimits({ securityLog() {} });
  if (previousLimit === undefined) delete process.env.GLOBAL_RATE_LIMIT;
  else process.env.GLOBAL_RATE_LIMIT = previousLimit;

  const app = express();
  app.use((req, res, next) => (
    req.method === 'GET' && req.path === '/health'
      ? limits.healthLimiter(req, res, next)
      : limits.globalLimiter(req, res, next)
  ));
  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.get('/courses', (req, res) => res.json({ data: [] }));
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${origin}/courses`)).status, 200);
    assert.equal((await fetch(`${origin}/courses`)).status, 429);
    for (let count = 0; count < 120; count += 1) {
      assert.equal((await fetch(`${origin}/health`)).status, 200);
    }
    assert.equal((await fetch(`${origin}/health`)).status, 429);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});
