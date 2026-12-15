// Runs before every test file is imported, so the app boots against the test
// database with a deterministic secret.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-key-with-enough-length-1234';
process.env.APP_URL = 'http://localhost:3000';
