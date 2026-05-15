import { Sequelize } from "@sequelize/core";
import { PostgresDialect } from "@sequelize/postgres";
import { ConfigService } from "@nestjs/config";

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
    pool: { max: 20, min: 0, acquire: 30000, idle: 10000 },
    // SSL connection options go at root level for @sequelize/postgres v7
    ...(sslEnabled && {
      ssl: {
        rejectUnauthorized: false,
      },
    }),
  });
}
