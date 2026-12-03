const mongoose = require('mongoose');

let memoryServer = null;

async function connectDB(uriOverride) {
  let mongoUri = uriOverride || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/wattwise';

  if (process.env.USE_IN_MEMORY_DB === 'true' && !uriOverride) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    mongoUri = memoryServer.getUri('wattwise');
    console.log(`[DB] Using in-memory MongoDB at ${mongoUri}`);
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(mongoUri, {
    family: 4,
    serverSelectionTimeoutMS: 12000,
  });
  console.log(`[DB] Connected to MongoDB: ${mongoose.connection.name}`);
  return mongoose.connection;
}

async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

module.exports = { connectDB, disconnectDB };
