import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse } from '@nestjs/swagger';
import type { Core } from '../core/index.js';
import {
  DEFAULT_LIMIT,
  DEFAULT_NEARBY_LIMIT,
  DEFAULT_RADIUS_KM,
  MAX_DAYS,
  MAX_LIMIT,
  MAX_NEARBY_LIMIT,
  MAX_RADIUS_KM,
  STATES,
} from '../core/query.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import {
  earthquakeList,
  invalidQuery,
  nearby,
  openApiSchema,
  unavailable,
  warningList,
} from './schemas.js';
import { CORE } from './tokens.js';

const UF = { name: 'uf', description: 'State', schema: { type: 'string', enum: [...STATES] } };
const MUNICIPALITY = {
  name: 'municipality',
  description: '7 digit IBGE code',
  schema: { type: 'string', pattern: '^\\d{7}$', example: '3505500' },
};
const POINT = [
  { name: 'lat', description: 'Latitude of your point, with lon', schema: { type: 'number' } },
  { name: 'lon', description: 'Longitude of your point, with lat', schema: { type: 'number' } },
  {
    name: 'radius_km',
    description: 'Radius around the point',
    schema: { type: 'number', default: DEFAULT_RADIUS_KM, maximum: MAX_RADIUS_KM },
  },
];
const PAGE = [
  {
    name: 'limit',
    description: 'Rows to return',
    schema: { type: 'integer', default: DEFAULT_LIMIT, maximum: MAX_LIMIT },
  },
  { name: 'offset', description: 'Rows to skip', schema: { type: 'integer', default: 0 } },
];

type Parameter = Omit<Parameters<typeof ApiQuery>[0], 'required'>;

function Docs(
  parameters: Parameter[],
  ok: Parameters<typeof openApiSchema>[0],
  down: string,
): MethodDecorator {
  const decorators = [
    ...parameters.map((p) => ApiQuery({ ...p, required: false })),
    ApiResponse({ status: 200, schema: openApiSchema(ok) }),
    ApiResponse({
      status: 400,
      description: 'A parameter is not valid',
      schema: openApiSchema(invalidQuery),
    }),
    ApiResponse({ status: 429, description: 'Too many requests' }),
    ApiResponse({ status: 503, description: down, schema: openApiSchema(unavailable) }),
  ];
  return (target, key, descriptor) => {
    for (const decorate of decorators) decorate(target, key, descriptor);
  };
}

@Controller('v1')
@UseGuards(RateLimitGuard)
export class PlacesController {
  constructor(@Inject(CORE) private readonly core: Core) {}

  @Get('earthquakes')
  @ApiOperation({ summary: 'Tremors in Brazil in the last 12 months, from USP' })
  @Docs(
    [
      UF,
      ...POINT,
      {
        name: 'days',
        description: 'Days back',
        schema: { type: 'integer', default: MAX_DAYS, maximum: MAX_DAYS },
      },
      { name: 'min_magnitude', description: 'Smallest magnitude', schema: { type: 'number' } },
      ...PAGE,
    ],
    earthquakeList,
    'No recent data from USP',
  )
  earthquakes(@Query() query: Record<string, unknown>) {
    return this.core.quakes.search({ ...query });
  }

  @Get('warnings')
  @ApiOperation({ summary: 'INMET weather warnings in force or announced' })
  @Docs(
    [
      UF,
      MUNICIPALITY,
      ...POINT,
      {
        name: 'hail',
        description: 'true: only warnings that mention hail',
        schema: { type: 'boolean' },
      },
      ...PAGE,
    ],
    warningList,
    'No recent data from INMET',
  )
  warnings(@Query() query: Record<string, unknown>) {
    return this.core.warnings.search({ ...query });
  }

  @Get('nearby')
  @ApiOperation({ summary: 'Fire, tremors and warnings around a point or in a municipality' })
  @Docs(
    [
      MUNICIPALITY,
      ...POINT,
      {
        name: 'limit',
        description: 'Rows of each kind',
        schema: { type: 'integer', default: DEFAULT_NEARBY_LIMIT, maximum: MAX_NEARBY_LIMIT },
      },
    ],
    nearby,
    'No recent data from any source',
  )
  nearby(@Query() query: Record<string, unknown>) {
    return this.core.nearby.search({ ...query });
  }
}
