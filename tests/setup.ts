// Integration tests write and delete rows. Only an explicitly provided test database is used.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ||
  'postgresql://test:test@127.0.0.1:1/global_careers_test';
