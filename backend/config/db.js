const mongoose = require('mongoose');

let memoryServer = null;
let pendingConnect = null;

async function connectDB(uriOverride) {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  if (pendingConnect) {
    return pendingConnect;
  }

  let mongoUri = uriOverride || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/wattwise';

  if (process.env.USE_IN_MEMORY_DB === 'true' && !uriOverride) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    mongoUri = memoryServer.getUri('wattwise');
    console.log(`[DB] Using in-memory MongoDB at ${mongoUri}`);
  }

  mongoose.set('strictQuery', true);
  pendingConnect = mongoose
    .connect(mongoUri, {
      family: 4,
      serverSelectionTimeoutMS: 12000,
    })
    .then(() => {
      console.log(`[DB] Connected to MongoDB: ${mongoose.connection.name}`);
      return mongoose.connection;
    })
    .finally(() => {
      pendingConnect = null;
    });

  return pendingConnect;
}

async function disconnectDB() {
  pendingConnect = null;
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

module.exports = { connectDB, disconnectDB };
