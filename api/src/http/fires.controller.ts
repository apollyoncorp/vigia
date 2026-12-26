import { pipeline } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { Controller, Get, Inject, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { Core } from '../core/index.js';
import {
  DEFAULT_LIMIT,
  DEFAULT_RADIUS_KM,
  InvalidQueryError,
  MAX_LIMIT,
  MAX_RADIUS_KM,
  STATES,
} from '../core/query.js';
import { FireMapService } from './fire-map.service.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import {
  fireList,
  fireMap,
  fireSummary,
  invalidQuery,
  openApiSchema,
  unavailable,
} from './schemas.js';
import { CORE } from './tokens.js';

const PARAMETERS = [
  { name: 'uf', description: 'State', schema: { type: 'string', enum: [...STATES] } },
  {
    name: 'municipality',
    description: '7 digit IBGE code',
    schema: { type: 'string', pattern: '^\\d{7}$', example: '3505500' },
  },
  { name: 'lat', description: 'Latitude of your point, with lon', schema: { type: 'number' } },
  { name: 'lon', description: 'Longitude of your point, with lat', schema: { type: 'number' } },
  {
    name: 'radius_km',
    description: 'Radius around the point',
    schema: { type: 'number', default: DEFAULT_RADIUS_KM, maximum: MAX_RADIUS_KM },
  },
  {
    name: 'since',
    description: 'Hours back (1h to 48h) or an ISO 8601 time inside the last 48 hours',
    schema: { type: 'string', example: '6h' },
  },
  { name: 'satellite', description: 'For example GOES-19', schema: { type: 'string' } },
  {
    name: 'limit',
    description: 'Rows to return (in the summary, municipalities)',
    schema: { type: 'integer', default: DEFAULT_LIMIT, maximum: MAX_LIMIT },
  },
  { name: 'offset', description: 'Rows to skip', schema: { type: 'integer', default: 0 } },
] as const;

function FireQueryDocs(ok: Parameters<typeof openApiSchema>[0]): MethodDecorator {
  const decorators = [
    ...PARAMETERS.map((p) => ApiQuery({ ...p, required: false })),
    ApiResponse({ status: 200, description: 'Hot spots', schema: openApiSchema(ok) }),
    ApiResponse({
      status: 400,
      description: 'A parameter is not valid',
      schema: openApiSchema(invalidQuery),
    }),
    ApiResponse({ status: 429, description: 'Too many requests' }),
    ApiResponse({
      status: 503,
      description: 'No recent data from INPE',
      schema: openApiSchema(unavailable),
    }),
  ];
  return (target, key, descriptor) => {
    for (const decorate of decorators) decorate(target, key, descriptor);
  };
}

@Controller('v1/fires')
@UseGuards(RateLimitGuard)
export class FiresController {
  constructor(
    @Inject(CORE) private readonly core: Core,
    private readonly maps: FireMapService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Hot spots of the last 48 hours, nearest first when a point is given' })
  @FireQueryDocs(fireList)
  search(@Query() query: Record<string, unknown>) {
    return this.core.fires.search({ ...query });
  }

  @Get('summary')
  @ApiOperation({ summary: 'Counts by state, municipality, biome and satellite' })
  @FireQueryDocs(fireSummary)
  summary(@Query() query: Record<string, unknown>) {
    return this.core.fires.summary({ ...query });
  }

  @Get('map')
  @ApiOperation({
    summary: 'Every hot spot of the last 48 hours in columns, to draw a map. It takes no parameter',
    description:
      'Compressed (br or gzip), with an ETag: send If-None-Match to get a 304. In meta, generated_at and age_seconds are of the time the answer was prepared, which is after each collection.',
  })
  @ApiResponse({ status: 200, description: 'Hot spots', schema: openApiSchema(fireMap) })
  @ApiResponse({ status: 304, description: 'Nothing changed' })
  @ApiResponse({
    status: 400,
    description: 'A parameter was sent',
    schema: openApiSchema(invalidQuery),
  })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  @ApiResponse({
    status: 503,
    description: 'No recent data from INPE',
    schema: openApiSchema(unavailable),
  })
  async map(
    @Query() query: Record<string, unknown>,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const extra = Object.keys(query);
    if (extra.length > 0) {
      throw new InvalidQueryError(
        extra.map((field) => ({ field, message: 'The map takes no parameter.' })),
      );
    }
    const { etag, br, gzip } = await this.maps.current();
    res.set({ ETag: etag, 'Cache-Control': 'public, max-age=60', Vary: 'Accept-Encoding' });
    if (req.headers['if-none-match']?.split(',').some((tag) => tag.trim() === etag)) {
      res.status(304).end();
      return;
    }
    res.type('json');
    const encoding = req.acceptsEncodings('br', 'gzip', 'identity');
    if (encoding === 'br' || encoding === 'gzip') {
      res.set('Content-Encoding', encoding).send(encoding === 'br' ? br : gzip);
    } else {
      // Rare: a client that takes no compression. Unpacked in pieces as it reads.
      pipeline(createGunzip().end(gzip), res, () => {});
    }
  }
}
