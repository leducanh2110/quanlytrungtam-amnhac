const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI);
    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    throw new Error('Database connection failed. Check MONGODB_URI and network configuration.');
  }
};

module.exports = connectDB;
