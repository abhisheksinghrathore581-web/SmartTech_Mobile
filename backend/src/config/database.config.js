const mongoose = require('mongoose');
const env = require('./environment.config');

/**
 * Connect to MongoDB using Mongoose with the URI from environment configuration.
 * @param {string} [uri] Optional override URI (primarily for testing).
 * @returns {Promise<typeof mongoose>}
 */
async function connectDatabase(uri) {
  const connectionUri = uri || env.mongoUri;
  if (!connectionUri) {
    throw new Error('MongoDB connection URI is missing.');
  }

  mongoose.set('strictQuery', true);

  try {
    const conn = await mongoose.connect(connectionUri, {
      autoIndex: true
    });

    if (!env.isTest) {
      console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
    }

    return conn;
  } catch (error) {
    console.error(`MongoDB connection error: ${error.message}`);
    throw error;
  }
}

/**
 * Gracefully close the active Mongoose connection.
 * @returns {Promise<void>}
 */
async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
}

/**
 * Check whether MongoDB replica set / transaction sessions are supported.
 * @returns {boolean}
 */
function supportsTransactions() {
  try {
    const topology = mongoose.connection.client && mongoose.connection.client.topology;
    const type = topology && topology.description && topology.description.type;
    return type === 'ReplicaSetWithPrimary' || type === 'Sharded';
  } catch (_) {
    return false;
  }
}

/**
 * Execute an async callback inside a Mongoose transaction when supported,
 * falling back cleanly on standalone MongoDB instances while keeping error propagation.
 * @param {(session: import('mongoose').ClientSession | null) => Promise<T>} work
 * @template T
 * @returns {Promise<T>}
 */
async function runInTransaction(work) {
  if (!supportsTransactions()) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  connectDatabase,
  disconnectDatabase,
  supportsTransactions,
  runInTransaction
};
