import type { IncomingMessage, ServerResponse } from 'node:http';
import { All, Controller, Inject, Logger, Req, Res, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { toNodeHandler } from '@modelcontextprotocol/node';
import {
  createMcpHandler,
  validateHostHeader,
  validateOriginHeader,
} from '@modelcontextprotocol/server';
import type { Config } from '../config.js';
import type { Core } from '../core/index.js';
import { createMcpServer } from '../mcp/server.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import { CONFIG, CORE } from './tokens.js';

/** A tool call is a few hundred bytes. */
export const MCP_MAX_BODY_BYTES = 16 * 1024;
const LOCAL = ['localhost', '127.0.0.1', '[::1]'];

const silent = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };

/**
 * The MCP server over Streamable HTTP, with no session: each POST stands alone. It takes one
 * message per request, so the rate limit counts tool calls as it counts API calls.
 */
@ApiExcludeController()
@Controller('mcp')
@UseGuards(RateLimitGuard)
export class McpController {
  private readonly logger = new Logger('Mcp');
  private readonly serve: ReturnType<typeof toNodeHandler>;
  private readonly hosts: string[];
  private readonly origins: string[];

  constructor(@Inject(CORE) core: Core, @Inject(CONFIG) config: Config) {
    const report = (name: string) => this.logger.warn(name);
    this.serve = toNodeHandler(
      createMcpHandler(() => createMcpServer(core, report), {
        responseMode: 'json',
        // No subscriptions: nothing keeps a connection open.
        maxSubscriptions: 0,
        keepAliveMs: 0,
        logger: silent,
        onerror: (error) => report(error.name),
      }),
      { maxRequestBodySize: MCP_MAX_BODY_BYTES, onerror: (error) => report(error.name) },
    );
    this.hosts = [...LOCAL, ...config.mcpAllowedHosts];
    this.origins = [...this.hosts, ...config.mcpAllowedOrigins];
  }

  @All()
  async handle(@Req() req: IncomingMessage, @Res() res: ServerResponse): Promise<void> {
    // A web page must not reach this server through a name it controls (DNS rebinding).
    if (
      !validateHostHeader(req.headers.host, this.hosts).ok ||
      !validateOriginHeader(req.headers.origin, this.origins).ok
    ) {
      return refuse(res, 403, 'This server does not answer to that Host or Origin.');
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return refuse(res, 405, 'Send a POST.');
    }
    const body = await readBody(req, MCP_MAX_BODY_BYTES);
    if (body === null) {
      res.setHeader('Connection', 'close');
      return refuse(res, 413, 'The request is too large.');
    }
    let message: unknown;
    try {
      message = JSON.parse(body);
    } catch {
      return refuse(res, 400, 'The body is not valid JSON.');
    }
    if (typeof message !== 'object' || message === null || Array.isArray(message)) {
      return refuse(res, 400, 'Send one JSON-RPC message per request.');
    }
    await this.serve(req as Parameters<typeof this.serve>[0], res, message);
  }
}

async function readBody(req: IncomingMessage, maxBytes: number): Promise<string | null> {
  if (Number(req.headers['content-length']) > maxBytes) return null;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxBytes) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function refuse(res: ServerResponse, status: number, message: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32600, message }, id: null }));
}
