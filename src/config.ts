import { MigrationConfig } from "drizzle-orm/migrator";

process.loadEnvFile();


function envOrThrow(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing environment variable: ${key}`);
  }
  return value;
}

type APIConfig = {
};
type DBConfig = {
  url: string;
  migrationConfig: MigrationConfig;
};


const migrationConfig = {
  migrationsFolder: "./src/db/migrations",
};
export const config: {
  db: DBConfig;
} = {
  db: {
    url: envOrThrow("DB_URL"),
    migrationConfig: migrationConfig,
  },
};