const test = require('node:test');
const assert = require('node:assert/strict');
const { requireEnv, loadAndValidateEnv } = require('../../src/config/env');

test('requireEnv throws when environment variable is missing', () => {
  const prev = process.env.TEST_MISSING_ENV_VAR;
  delete process.env.TEST_MISSING_ENV_VAR;
  assert.throws(() => requireEnv('TEST_MISSING_ENV_VAR'), /Missing required environment variable/);
  if (prev !== undefined) process.env.TEST_MISSING_ENV_VAR = prev;
});

test('loadAndValidateEnv throws if JWT_SECRET is missing', () => {
  const prevJwt = process.env.JWT_SECRET;
  const prevTeamJwt = process.env.TEAM_JWT_SECRET;
  try {
    delete process.env.JWT_SECRET;
    process.env.TEAM_JWT_SECRET = 'a'.repeat(64);
    assert.throws(() => loadAndValidateEnv(), /JWT_SECRET/);
  } finally {
    if (prevJwt !== undefined) process.env.JWT_SECRET = prevJwt;
    else delete process.env.JWT_SECRET;
    if (prevTeamJwt !== undefined) process.env.TEAM_JWT_SECRET = prevTeamJwt;
    else delete process.env.TEAM_JWT_SECRET;
  }
});

test('loadAndValidateEnv throws if TEAM_JWT_SECRET is missing', () => {
  const prevJwt = process.env.JWT_SECRET;
  const prevTeamJwt = process.env.TEAM_JWT_SECRET;
  try {
    process.env.JWT_SECRET = 'a'.repeat(64);
    delete process.env.TEAM_JWT_SECRET;
    assert.throws(() => loadAndValidateEnv(), /TEAM_JWT_SECRET/);
  } finally {
    if (prevJwt !== undefined) process.env.JWT_SECRET = prevJwt;
    else delete process.env.JWT_SECRET;
    if (prevTeamJwt !== undefined) process.env.TEAM_JWT_SECRET = prevTeamJwt;
    else delete process.env.TEAM_JWT_SECRET;
  }
});
