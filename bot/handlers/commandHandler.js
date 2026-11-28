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

export async function loadCommands(client, commandsDir = path.resolve(process.cwd(), 'bot/commands')) {
  client.commands.clear();
  client.aliases.clear();

  const files = walkJsFiles(commandsDir).sort();
  const report = { loaded: [], failed: [], duplicates: [] };

  for (const file of files) {
    const rel = path.relative(process.cwd(), file);
    try {
      const mod = await import(`${pathToFileURL(file).href}?v=${Date.now()}`);
      const cmd = mod.default;

      if (!cmd || typeof cmd !== 'object') {
        throw new Error('Command file must export a default object.');
      }
      if (!cmd.name || typeof cmd.name !== 'string') {
        throw new Error('Command missing valid string "name".');
      }
      if (!cmd.description || typeof cmd.description !== 'string') {
        throw new Error('Command missing valid string "description".');
      }
      if (!cmd.category || typeof cmd.category !== 'string') {
        throw new Error('Command missing valid string "category".');
      }
      if (typeof cmd.execute !== 'function') {
        throw new Error('Command missing "execute(ctx)" function.');
      }
      if (client.commands.has(cmd.name)) {
        report.duplicates.push({ name: cmd.name, file: rel });
        throw new Error(`Duplicate command name "${cmd.name}".`);
      }

      if (cmd.slash && typeof cmd.slash.toJSON === 'function') {
        const json = cmd.slash.toJSON();
        if (!/^[\w-]{1,32}$/.test(json.name)) {
          throw new Error(`Invalid slash command name "${json.name}".`);
        }
      }

      cmd._filePath = rel;
      client.commands.set(cmd.name, cmd);

      if (Array.isArray(cmd.aliases)) {
        for (const alias of cmd.aliases) {
          const cleanAlias = String(alias).toLowerCase();
          if (client.commands.has(cleanAlias) || client.aliases.has(cleanAlias)) {
            report.duplicates.push({ name: cleanAlias, file: rel });
            logger.warn('CommandLoader', `Duplicate alias "${cleanAlias}" in ${rel}`);
          } else {
            client.aliases.set(cleanAlias, cmd.name);
          }
        }
      }

      report.loaded.push({ name: cmd.name, category: cmd.category, file: rel, hasSlash: Boolean(cmd.slash), hasPrefix: cmd.prefix !== false });
    } catch (err) {
      logger.error('CommandLoader', `Failed loading ${rel}: ${err.message}`);
      report.failed.push({ file: rel, error: err.message });
    }
  }

  logger.info('CommandLoader', `Loaded ${report.loaded.length} commands (${report.failed.length} failed, ${report.duplicates.length} duplicates).`);
  return report;
}
