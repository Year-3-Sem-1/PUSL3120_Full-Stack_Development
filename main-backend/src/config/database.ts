import dns from 'node:dns';
import mongoose from 'mongoose';

dns.setServers(['8.8.8.8', '1.1.1.1']);

let listenersAttached = false;

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    console.log('MongoDB connected successfully.');
  });

  mongoose.connection.on('error', (error: Error) => {
    console.error('MongoDB connection error:', error.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB disconnected.');
  });
}

export async function connectDatabase(uri: string): Promise<typeof mongoose> {
  attachConnectionListeners();
  try {
    return await mongoose.connect(uri, {
      autoIndex: false,
      autoCreate: false,
      serverSelectionTimeoutMS: 5_000,
      maxPoolSize: 20,
    });
  } catch (error) {
    console.error('Initial MongoDB connection failure:', error instanceof Error ? error.message : error);
    throw error;
  }
}

export function disconnectDatabase() {
  return mongoose.disconnect();
}

export function databaseIsReady() {
  return mongoose.connection.readyState === 1;
}
