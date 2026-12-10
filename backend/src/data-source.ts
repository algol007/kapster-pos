import "reflect-metadata";
import { config } from "dotenv";
import { join } from "path";
import { DataSource } from "typeorm";
import { ENTITIES } from "./entities";

// Urutan sama dengan AppModule: environment proses > .env.local > .env (dotenv tidak menimpa yang sudah ada).
config({ path: ".env.local" });
config({ path: ".env" });

/** Dipakai CLI TypeORM (migration:generate, migration:run, migration:revert) dan script di src/cli. */
export default new DataSource({
  type: "postgres",
  url: process.env.DATABASE_URL,
  entities: ENTITIES,
  migrations: [join(__dirname, "migrations", "*.js")],
});
