import { getDb } from '../../database/connection.js';
import { CATEGORY_LABELS, PERMISSION_LABELS } from '../../../shared/constants/index.js';

function getTelemetryMap(hours = 24) {
  try {
    const db = getDb();
    const since = Date.now() - hours * 60 * 60 * 1000;
    const rows = db.prepare(`
      SELECT command_name,
             COUNT(*) AS executions,
             SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) AS failures,
             AVG(latency_ms) AS avg_latency_ms
      FROM command_telemetry
      WHERE created_at >= ?
      GROUP BY command_name
    `).all(since);
    return new Map(rows.map((r) => [r.command_name, r]));
  } catch {
    return new Map();
  }
}

export const commandRegistryService = {
  buildCatalog(client) {
    const commands = [...(client?.commands?.values?.() || [])];
    const telemetry = getTelemetryMap(24);

    return commands
      .map((cmd) => {
        const slashJson = cmd.slash?.toJSON?.() || null;
        const subcommands = [];
        const options = [];
        if (slashJson?.options) {
          for (const opt of slashJson.options) {
            if (opt.type === 1) {
              subcommands.push({
                name: opt.name,
                description: opt.description,
                optionsCount: Array.isArray(opt.options) ? opt.options.length : 0,
              });
            } else {
              options.push({
                name: opt.name,
                description: opt.description,
                required: Boolean(opt.required),
              });
            }
          }
        }
        const stats = telemetry.get(cmd.name);
        return {
          name: cmd.name,
          aliases: Array.isArray(cmd.aliases) ? cmd.aliases : [],
          description: cmd.description || '',
          category: cmd.category || 'utility',
          categoryLabel: CATEGORY_LABELS[cmd.category] || cmd.category || 'Utility',
          usage: cmd.usage || `/${cmd.name}`,
          minLevel: cmd.minLevel ?? 0,
          permissionLabel: PERMISSION_LABELS[cmd.minLevel ?? 0] || 'Member',
          cooldown: cmd.cooldown ?? 3,
          hasSlash: Boolean(cmd.slash),
          supportsPrefix: cmd.prefix !== false,
          slashJson,
          subcommands,
          options,
          executions24h: stats?.executions || 0,
          failures24h: stats?.failures || 0,
          avgLatencyMs: stats?.avg_latency_ms ? Math.round(stats.avg_latency_ms) : 0,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  getCommandDetail(client, query) {
    const clean = String(query || '').trim().toLowerCase().replace(/^[/\-]/, '');
    if (!clean) return null;
    const catalog = this.buildCatalog(client);
    return catalog.find((c) => c.name === clean || c.aliases.includes(clean)) || null;
  },

  auditRegistry(client) {
    const catalog = this.buildCatalog(client);
    const seenNames = new Set();
    const seenAliases = new Map();
    const duplicateNames = [];
    const duplicateAliases = [];
    const schemaWarnings = [];

    for (const item of catalog) {
      if (seenNames.has(item.name)) duplicateNames.push(item.name);
      seenNames.add(item.name);

      for (const alias of item.aliases) {
        if (seenNames.has(alias) || seenAliases.has(alias)) {
          duplicateAliases.push(`${alias} (${item.name} vs ${seenAliases.get(alias) || alias})`);
        } else {
          seenAliases.set(alias, item.name);
        }
      }

      if (!item.description || item.description.length > 200) {
        schemaWarnings.push(`${item.name}: missing or overly long command description`);
      }
      if (item.slashJson) {
        if (!/^[\w-]{1,32}$/.test(item.slashJson.name) || item.slashJson.name !== item.slashJson.name.toLowerCase()) {
          schemaWarnings.push(`${item.name}: invalid slash command name "${item.slashJson.name}"`);
        }
        if (!item.slashJson.description || item.slashJson.description.length > 100) {
          schemaWarnings.push(`${item.name}: slash description exceeds 100 chars`);
        }
        if ((item.slashJson.options?.length || 0) > 25) {
          schemaWarnings.push(`${item.name}: slash option/subcommand count exceeds Discord limit (25)`);
        }
      }
    }

    const totalExecutions24h = catalog.reduce((a, b) => a + b.executions24h, 0);
    const totalFailures24h = catalog.reduce((a, b) => a + b.failures24h, 0);

    return {
      ok: duplicateNames.length === 0 && duplicateAliases.length === 0 && schemaWarnings.length === 0,
      generatedAt: Date.now(),
      totalCommands: catalog.length,
      slashCount: catalog.filter((c) => c.hasSlash).length,
      prefixCount: catalog.filter((c) => c.supportsPrefix).length,
      duplicateNames,
      duplicateAliases,
      schemaWarnings,
      telemetrySummary: {
        totalExecutions24h,
        totalFailures24h,
      },
      commands: catalog,
    };
  },

  formatAuditMarkdown(audit) {
    const lines = [
      '# WVRP Dynamic Command Registry Audit',
      `Generated: ${new Date(audit.generatedAt).toISOString()}`,
      `Total Commands: ${audit.totalCommands} (Slash: ${audit.slashCount}, Prefix: ${audit.prefixCount})`,
      `24h Executions: ${audit.telemetrySummary.totalExecutions24h} (${audit.telemetrySummary.totalFailures24h} failures)`,
      `Integrity OK: ${audit.ok ? 'YES' : 'NO'}`,
      '',
      '## Schema Warnings',
      audit.schemaWarnings.length ? audit.schemaWarnings.map((w) => `- ${w}`).join('\n') : '- None',
      '',
      '## Registered Commands',
      '| Command | Category | Min Permission | Cooldown | 24h Runs | 24h Fails |',
      '| --- | --- | --- | --- | --- | --- |',
      ...audit.commands.map((c) =>
        `| /${c.name} | ${c.categoryLabel} | ${c.permissionLabel} | ${c.cooldown}s | ${c.executions24h} | ${c.failures24h} |`
      ),
    ];
    return lines.join('\n');
  },
};
