import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { LOG_REDACT_PATHS } from './log-redaction';

@Module({
  imports: [
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const pretty = config.get<boolean>('logging.pretty');
        const level = config.get<string>('logging.level') ?? 'info';
        const appName = config.get<string>('logging.appName') ?? 'ipa-backend';

        return {
          pinoHttp: {
            level,
            redact: {
              paths: LOG_REDACT_PATHS,
              censor: '[REDACTED]',
            },
            customProps: () => ({
              app: appName,
              env: process.env.NODE_ENV ?? 'development',
            }),
            transport: pretty
              ? {
                  target: 'pino-pretty',
                  options: {
                    singleLine: true,
                    colorize: true,
                    translateTime: 'SYS:standard',
                  },
                }
              : undefined,
          },
        };
      },
    }),
  ],
  exports: [LoggerModule],
})
export class AppLoggerModule {}
