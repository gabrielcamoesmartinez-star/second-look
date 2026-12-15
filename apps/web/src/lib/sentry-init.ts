/**
 * Error capture only, so the lazy chunk stays small: the Sentry browser client with the default
 * error integrations, and no tracing or session replay code.
 */
import { BrowserClient, defaultStackParser, getDefaultIntegrations, makeFetchTransport, setCurrentClient, type BrowserOptions } from '@sentry/react';

export function init(options: BrowserOptions): void {
  const client = new BrowserClient({
    ...options,
    transport: makeFetchTransport,
    stackParser: defaultStackParser,
    integrations: getDefaultIntegrations(options),
  });
  setCurrentClient(client);
  client.init();
}
