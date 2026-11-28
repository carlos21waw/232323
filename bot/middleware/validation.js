export function validateArgs(args, schema = []) {
  const errors = [];
  for (let i = 0; i < schema.length; i++) {
    const rule = schema[i];
    const val = args[i];
    if (rule.required && (val === undefined || val === null || String(val).trim() === '')) {
      errors.push(`Missing required argument: \`${rule.name}\`.`);
    }
  }
  return { valid: errors.length === 0, errors };
}
