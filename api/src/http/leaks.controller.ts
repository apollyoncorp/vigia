import {
  Controller,
  HttpCode,
  Inject,
  PayloadTooLargeException,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { Core } from '../core/index.js';
import { emailHash, type LeakAnswer } from '../core/leaks/service.js';
import { InvalidQueryError } from '../core/query.js';
import { readBody } from './body.js';
import { LeakGuard } from './leak.guard.js';
import { CORE } from './tokens.js';

export const LEAK_PATH = '/v1/leaks';
const MAX_BODY_BYTES = 512;

const shape = z.union([
  z.strictObject({ email_hash: z.string().regex(/^([0-9a-f]{24}|[0-9a-f]{64})$/) }),
  z.strictObject({
    email: z
      .string()
      .trim()
      .max(254)
      .regex(/^[^\s@,;<>"]{1,64}@[^\s@,;<>"]+\.[^\s@,;<>".]{2,}$/),
  }),
]);

const invalid = () =>
  new InvalidQueryError([
    {
      field: 'email_hash',
      message:
        'Send a JSON object with email_hash, the SHA-256 of the address in lower case (24 or 64 hex characters), or with email.',
    },
  ]);

/**
 * Left out of the OpenAPI document and of the MCP server: it is for one page, not an open e-mail
 * search. The address travels in the body, never in the URL, and nothing keeps it.
 */
@ApiExcludeController()
@Controller('v1/leaks')
@UseGuards(LeakGuard)
export class LeaksController {
  constructor(@Inject(CORE) private readonly core: Core) {}

  @Post('email')
  @HttpCode(200)
  async email(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<LeakAnswer> {
    res.setHeader('Cache-Control', 'no-store');
    if (!req.is('application/json')) throw invalid();
    const body = await readBody(req, MAX_BODY_BYTES);
    if (body === null) {
      res.setHeader('Connection', 'close');
      throw new PayloadTooLargeException();
    }
    let value: z.infer<typeof shape>;
    try {
      value = shape.parse(JSON.parse(body));
    } catch {
      // The parser quotes what it read, so its error goes no further.
      throw invalid();
    }
    return this.core.leaks.search('email' in value ? emailHash(value.email) : value.email_hash);
  }
}
