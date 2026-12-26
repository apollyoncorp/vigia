import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { readConfig, USER_AGENT } from './config.js';
import { createCore } from './core/index.js';
import { createApp } from './http/app.js';

const config = readConfig(process.env);
const log = new Logger('Collector');
const core = createCore({
  fetch,
  now: Date.now,
  userAgent: USER_AGENT,
  onError: (message) => log.warn(message),
});
const app = await createApp({ config, core, schedule: true });
await app.listen(config.port, config.host);
new Logger('Vigia').log(`listening on ${config.host}:${config.port}`);
