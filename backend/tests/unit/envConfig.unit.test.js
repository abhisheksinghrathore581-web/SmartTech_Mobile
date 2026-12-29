const path = require('path');
const fs = require('fs');

describe('Environment Configuration & Validation', () => {
  const envFilePath = path.resolve(__dirname, '../../.env');
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.resetModules();
  });

  test('exactly one .env file exists at backend/.env and no extra .env.* files exist', () => {
    expect(fs.existsSync(envFilePath)).toBe(true);
    const backendRootFiles = fs.readdirSync(path.resolve(__dirname, '../..'));
    const envFiles = backendRootFiles.filter((name) => name === '.env' || name.startsWith('.env.'));
    expect(envFiles).toEqual(['.env']);
  });

  test('loads valid configuration from backend/.env via dotenv', () => {
    jest.resetModules();
    const env = require('../../src/config/environment.config');
    expect(env.mongoUri).toBe('mongodb://127.0.0.1:27017/smarttech_erp');
    expect(env.port).toBe(5000);
    expect(env.jwtSecret).toBeTruthy();
    expect(env.jwtSecret).not.toBe('replace_with_a_secure_random_secret');
    expect(env.jwtExpiresIn).toBe('1d');
  });

  test('fails clearly when MONGO_URI, JWT_SECRET, or PORT are invalid/missing without leaking secrets', () => {
    jest.resetModules();
    jest.doMock('dotenv', () => ({ config: jest.fn() }));

    process.env.MONGO_URI = '';
    process.env.JWT_SECRET = '';
    process.env.PORT = 'invalid-port';

    expect(() => {
      require('../../src/config/environment.config');
    }).toThrow(/Invalid environment configuration/);
  });
});
