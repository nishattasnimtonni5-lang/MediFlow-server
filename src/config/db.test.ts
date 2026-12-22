import assert from 'node:assert/strict';
import { after, it, mock } from 'node:test';

let connectCalls = 0;
let connectImplementation: () => Promise<void> = () => Promise.resolve();
const mockMongoose = {
  connection: { readyState: 0 },
  connect: () => {
    connectCalls += 1;
    return connectImplementation();
  },
};

await mock.module('mongoose', { defaultExport: mockMongoose });
const { default: connectDB } = await import('./db.js');

const originalDatabaseUrl = process.env.DATABASE_URL;
after(() => {
  if (originalDatabaseUrl === undefined) {
    delete process.env.DATABASE_URL;
  } else {
    process.env.DATABASE_URL = originalDatabaseUrl;
  }
});

it('shares an in-flight connection and retries after a failed attempt', async () => {
  process.env.DATABASE_URL = 'mongodb://localhost/test';

  let resolveInitialConnection!: () => void;
  const initialConnection = new Promise<void>((resolve) => {
    resolveInitialConnection = resolve;
  });
  connectImplementation = () => initialConnection;

  const firstAttempt = connectDB();
  const concurrentAttempt = connectDB();
  assert.equal(connectCalls, 1);

  resolveInitialConnection();
  assert.equal(await firstAttempt, mockMongoose);
  assert.equal(await concurrentAttempt, mockMongoose);

  mockMongoose.connection.readyState = 1;
  await connectDB();
  assert.equal(connectCalls, 1);

  mockMongoose.connection.readyState = 0;
  const connectionError = new Error('connection failed');
  connectImplementation = () => Promise.reject(connectionError);
  await assert.rejects(connectDB(), connectionError);

  connectImplementation = () => Promise.resolve();
  assert.equal(await connectDB(), mockMongoose);
  assert.equal(connectCalls, 3);
});
