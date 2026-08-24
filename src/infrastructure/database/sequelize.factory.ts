import * as fs from "fs";
import { Sequelize } from "@sequelize/core";
import { PostgresDialect } from "@sequelize/postgres";
import { ConfigService } from "@nestjs/config";

/**
 * TLS options for the database connection.
 *
 * `rejectUnauthorized: false` negotiates TLS but never verifies the server
 * certificate, so an active MITM on the DB path can read and rewrite
 * everything, password hashes included. Supply DB_SSL_CA (a PEM path) to pin
 * the managed provider's CA and get real verification.
 *
 * Unverified TLS is still refused outright in production unless explicitly
 * acknowledged via DB_SSL_ALLOW_UNVERIFIED=true, so the insecure default cannot
 * survive a deploy unnoticed.
 */
function resolveSslOptions() {
  const caPath = process.env.DB_SSL_CA;
  if (caPath) {
    return { ca: fs.readFileSync(caPath, "utf8"), rejectUnauthorized: true };
  }

  const allowUnverified = process.env.DB_SSL_ALLOW_UNVERIFIED === "true";
  if (process.env.NODE_ENV === "production" && !allowUnverified) {
    throw new Error(
      "Database TLS is unverified: set DB_SSL_CA to the provider CA bundle, " +
        "or DB_SSL_ALLOW_UNVERIFIED=true to accept an unverified connection.",
    );
  }
  return { rejectUnauthorized: false };
}

export function createSequelizeInstance(config: ConfigService): Sequelize {
  const sslEnabled = process.env.DB_SSL !== "false";

  return new Sequelize({
    dialect: PostgresDialect,
    database: config.get<string>("database.name"),
    user: config.get<string>("database.username"),
    password: config.get<string>("database.password"),
    host: config.get<string>("database.host"),
    port: config.get<number>("database.port"),
    logging: process.env.NODE_ENV === "development" ? console.log : false,
    pool: {
      max: process.env.NODE_ENV === "development" ? 5 : 20,
      min: 0,
      acquire: 30000,
      idle: 10000,
    },
    // SSL connection options go at root level for @sequelize/postgres v7
    ...(sslEnabled && { ssl: resolveSslOptions() }),
  });
}
