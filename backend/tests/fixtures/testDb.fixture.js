const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { connectDatabase, disconnectDatabase } = require('../../src/config/database.config');

let mongoServer = null;

async function startTestDatabase() {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await connectDatabase(uri);

  // Ensure all unique/partial indexes are built before running constraint tests
  const models = Object.values(mongoose.models);
  await Promise.all(models.map((Model) => Model.syncIndexes()));

  return uri;
}

async function clearTestDatabase() {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
}

async function stopTestDatabase() {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
    mongoServer = null;
  }
}

module.exports = {
  startTestDatabase,
  clearTestDatabase,
  stopTestDatabase
};
