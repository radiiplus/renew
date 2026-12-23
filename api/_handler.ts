import type { IncomingMessage, ServerResponse } from 'node:http';
import { app } from '../server/index.js';

let ready: Promise<void> | undefined;

/** Reuse one initialized Fastify instance across warm serverless invocations. */
export async function handle(request: IncomingMessage, response: ServerResponse) {
  ready ||= Promise.resolve(app.ready()).then(() => undefined);
  await ready;
  app.server.emit('request', request, response);
}
