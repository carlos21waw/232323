export async function handleAutocomplete(client, interaction) {
  const command = client.commands.get(interaction.commandName);
  if (!command || typeof command.autocomplete !== 'function') {
    await interaction.respond([]).catch(() => null);
    return;
  }
  try {
    await command.autocomplete(interaction, client);
  } catch {
    await interaction.respond([]).catch(() => null);
  }
}
