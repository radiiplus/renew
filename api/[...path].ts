import type { IncomingMessage, ServerResponse } from 'node:http';
import { handle } from './_handler.js';

export default async function handler(request: IncomingMessage, response: ServerResponse) {
  await handle(request, response);
}
