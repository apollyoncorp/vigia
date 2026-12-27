import { type DynamicModule, type INestApplication, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ThrottlerModule } from '@nestjs/throttler';
import helmet from 'helmet';
import { type Config, VERSION } from '../config.js';
import type { Core } from '../core/index.js';
import { ClientCounter } from './client-counter.js';
import { CollectService } from './collect.service.js';
import { ErrorFilter } from './error.filter.js';
import { FireMapService } from './fire-map.service.js';
import { FiresController } from './fires.controller.js';
import { LeakGuard } from './leak.guard.js';
import { LEAK_PATH, LeaksController } from './leaks.controller.js';
import { McpController } from './mcp.controller.js';
import { PlacesController } from './places.controller.js';
import { StatusController } from './status.controller.js';
import { CONFIG, CORE, OPENAPI } from './tokens.js';

export interface AppOptions {
  config: Config;
  core: Core;
  /** Off in tests, which drive the collector by hand. */
  schedule: boolean;
  /** Leaves the start-up messages out. */
  quiet?: boolean;
}

@Module({})
class AppModule {
  static register(options: AppOptions, openapi: { document?: object }): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: 60_000, limit: options.config.requestsPerMinute }],
          storage: new ClientCounter(60_000),
        }),
        ...(options.schedule ? [ScheduleModule.forRoot()] : []),
      ],
      controllers: [
        FiresController,
        PlacesController,
        McpController,
        StatusController,
        ...(options.config.leaks ? [LeaksController] : []),
      ],
      providers: [
        { provide: CONFIG, useValue: options.config },
        { provide: CORE, useValue: options.core },
        { provide: OPENAPI, useValue: openapi },
        FireMapService,
        ...(options.config.leaks ? [LeakGuard] : []),
        ...(options.schedule ? [CollectService] : []),
      ],
    };
  }
}

export async function createApp(options: AppOptions): Promise<INestApplication> {
  const openapi: { document?: object } = {};
  const app = await NestFactory.create(AppModule.register(options, openapi), {
    logger: options.quiet ? ['error', 'warn'] : ['error', 'warn', 'log'],
    bodyParser: false,
    abortOnError: false,
  });
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
    }),
  );
  const reading = { origin: '*', methods: ['GET', 'HEAD'], maxAge: 86_400 };
  const searching = options.config.leaks && {
    origin: options.config.leaks.allowedOrigins,
    methods: ['POST'],
    allowedHeaders: ['content-type'],
    maxAge: 86_400,
  };
  app.enableCors((request: { url: string }, done: (error: null, cors: object) => void) => {
    const leaks = request.url.toLowerCase().startsWith(LEAK_PATH);
    done(null, (leaks && searching) || reading);
  });
  app.useGlobalFilters(new ErrorFilter());
  openapi.document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Vigia')
      .setDescription(
        'Fire hot spots (INPE), tremors (USP) and weather warnings (INMET) in Brazil. Not an emergency service: call 193 or 199.',
      )
      .setVersion(VERSION)
      .setLicense('MIT', 'https://github.com/apollyoncorp/vigia/blob/main/LICENSE')
      .build(),
  );
  app.enableShutdownHooks();
  return app;
}
