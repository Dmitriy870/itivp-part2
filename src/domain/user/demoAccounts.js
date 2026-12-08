const DEMO_EMAIL_DOMAIN = 'demo.profkurs.invalid';

function isDemoAccount(email) {
  return typeof email === 'string' && email.endsWith(`@${DEMO_EMAIL_DOMAIN}`);
}

module.exports = { DEMO_EMAIL_DOMAIN, isDemoAccount };
