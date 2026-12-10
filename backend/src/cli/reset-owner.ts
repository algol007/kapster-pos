import * as bcrypt from "bcryptjs";
import dataSource from "../data-source";
import { Role, User } from "../entities";

/**
 * Atur ulang password owner langsung ke database (perlu akses server).
 * Pemakaian: NEW_PASSWORD='password-baru' npm run owner:reset -- owner@email.com
 * OWNER_PASSWORD di .env hanya dipakai saat akun owner pertama dibuat, jadi mengubahnya tidak mengganti password yang sudah ada.
 */
async function main() {
  const email = process.argv[2]?.toLowerCase();
  const password = process.env.NEW_PASSWORD ?? process.argv[3];
  if (!email || !password || password.length < 8) {
    console.error(
      "Pemakaian: NEW_PASSWORD='minimal-8-karakter' npm run owner:reset -- <email-owner>",
    );
    process.exit(1);
  }
  const ds = await dataSource.initialize();
  const r = await ds
    .getRepository(User)
    .update(
      { email, role: Role.OWNER },
      { passwordHash: await bcrypt.hash(password, 10) },
    );
  await ds.destroy();
  if (!r.affected) {
    console.error("Owner dengan email itu tidak ditemukan.");
    process.exit(1);
  }
  console.log(
    "Password owner diperbarui. Token login lama tetap berlaku sampai kedaluwarsa; ganti JWT_SECRET kalau perlu memaksa semua login ulang.",
  );
}
main();
