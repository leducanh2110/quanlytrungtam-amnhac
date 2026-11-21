const mongoose = require('mongoose');
const { retryDatabase } = require('./database-retry.js');

const connectDB = async () => {
  try {
    require('./database-dns.js')();
    const options = require('./database-options.js')(process.env.MONGODB_URI);
    const conn = await retryDatabase(() => mongoose.connect(process.env.MONGODB_URI, options), {
      stage: 'database-connect', beforeRetry: () => mongoose.disconnect(),
    });
    console.log('✅ MongoDB connected.');
    return conn;
  } catch (error) {
    throw new Error('Database connection failed. Check MONGODB_URI and network configuration.', { cause: error });
  }
};

module.exports = connectDB;
