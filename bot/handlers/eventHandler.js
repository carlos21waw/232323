import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { logger } from '../utils/logger.js';

function walkJsFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkJsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      results.push(full);
    }
  }
  return results;
}

export async function loadEvents(client, eventsDir = path.resolve(process.cwd(), 'bot/events')) {
  const files = walkJsFiles(eventsDir).sort();
  const registeredNames = new Set();
  const loaded = [];
  const failed = [];

  for (const file of files) {
    const rel = path.relative(process.cwd(), file);
    try {
      const mod = await import(`${pathToFileURL(file).href}?v=${Date.now()}`);
      const evt = mod.default;
      if (!evt || !evt.name || typeof evt.execute !== 'function') {
        throw new Error('Event must export default { name, once?, execute }.');
      }
      if (registeredNames.has(`${evt.name}:${rel}`)) {
        continue;
      }
      registeredNames.add(`${evt.name}:${rel}`);

      const handler = (...args) => evt.execute(client, ...args);
      if (evt.once) {
        client.once(evt.name, handler);
      } else {
        client.on(evt.name, handler);
      }
      loaded.push({ name: evt.name, file: rel });
    } catch (err) {
      logger.error('EventLoader', `Failed loading ${rel}: ${err.message}`);
      failed.push({ file: rel, error: err.message });
    }
  }

  logger.info('EventLoader', `Loaded ${loaded.length} events (${failed.length} failed).`);
  return { loaded, failed };
}
