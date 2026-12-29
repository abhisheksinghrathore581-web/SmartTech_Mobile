const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const env = require('./config/environment.config');
const { connectDatabase, disconnectDatabase } = require('./config/database.config');
const app = require('./app');

let server = null;

async function startServer() {
  try {
    await connectDatabase(env.mongoUri);

    server = app.listen(env.port, () => {
      console.log(`SmartTech Mobile ERP backend listening on port ${env.port} (${env.nodeEnv})`);
    });
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`${signal} received. Shutting down gracefully...`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason instanceof Error ? reason.message : reason);
  shutdown('unhandledRejection');
});

startServer();
