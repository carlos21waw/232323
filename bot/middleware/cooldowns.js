export function checkCooldown(cooldownsMap, commandName, userId, cooldownSeconds = 3) {
  if (!cooldownSeconds || cooldownSeconds <= 0) return { onCooldown: false };
  const key = `${commandName}:${userId}`;
  const now = Date.now();
  const expiresAt = cooldownsMap.get(key) || 0;
  if (now < expiresAt) {
    const remainingSec = Math.ceil((expiresAt - now) / 1000);
    return { onCooldown: true, remainingSec };
  }
  cooldownsMap.set(key, now + cooldownSeconds * 1000);
  if (cooldownsMap.size > 5000) {
    for (const [k, exp] of cooldownsMap.entries()) {
      if (exp < now) cooldownsMap.delete(k);
    }
  }
  return { onCooldown: false };
}
