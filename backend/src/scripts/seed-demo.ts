import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { pool } from '../db.js';

async function main(): Promise<void> {
  const accounts = [
    { name: 'Admin Findloc', email: 'admin@findloc.test', role: 'admin', password: config.DEMO_ADMIN_PASSWORD },
    { name: 'Mitra Findloc', email: 'mitra@findloc.test', role: 'owner', password: config.DEMO_OWNER_PASSWORD },
  ] as const;

  try {
    for (const account of accounts) {
      const passwordHash = await bcrypt.hash(account.password, 12);
      await pool.execute(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE user_id = user_id`,
        [account.name, account.email, passwordHash, account.role],
      );
    }
    console.log('Akun demo siap. Mitra demo belum memiliki usaha; daftarkan usaha melalui API.');
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error('Gagal membuat akun demo:', error);
  process.exitCode = 1;
});
