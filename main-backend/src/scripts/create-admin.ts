import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { readMongoUri } from '../config/env.js';
import { createStaffAccount } from '../services/auth.js';
import { registration } from '../validators/auth.js';

try {
  const input = registration.safeParse({
    name: process.env.ADMIN_NAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
  if (!input.success)
    throw new Error(
      'Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD (12-72 bytes with upper and lower case letters and a number)',
    );
  await connectDatabase(readMongoUri());
  const admin = await createStaffAccount(input.data, 'admin');
  console.log(`Created admin account ${admin.id}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Admin creation failed');
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
