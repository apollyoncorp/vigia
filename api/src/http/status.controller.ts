import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { VERSION } from '../config.js';
import type { Core } from '../core/index.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import { openApiSchema, status } from './schemas.js';
import { CORE, OPENAPI } from './tokens.js';

@Controller()
@UseGuards(RateLimitGuard)
export class StatusController {
  constructor(
    @Inject(CORE) private readonly core: Core,
    @Inject(OPENAPI) private readonly openapi: { document?: object },
  ) {}

  @Get()
  @ApiExcludeEndpoint()
  index() {
    return {
      name: 'Vigia',
      version: VERSION,
      endpoints: [
        '/v1/nearby',
        '/v1/fires',
        '/v1/fires/summary',
        '/v1/fires/map',
        '/v1/earthquakes',
        '/v1/warnings',
        '/v1/status',
        '/openapi.json',
        '/mcp',
      ],
      repository: 'https://github.com/apollyoncorp/vigia',
    };
  }

  @Get('v1/status')
  @ApiOperation({ summary: 'Age and health of the data' })
  @ApiResponse({ status: 200, description: 'State of the sources', schema: openApiSchema(status) })
  status() {
    return { version: VERSION, ...this.core.status.read() };
  }

  @Get('openapi.json')
  @ApiExcludeEndpoint()
  document() {
    return this.openapi.document;
  }
}
