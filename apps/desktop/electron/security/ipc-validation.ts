/** Validate renderer input before it reaches a device provider. */
export function validateCommandArgs(value: unknown): { name?: string; command?: string } {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object') throw new TypeError('Command arguments must be an object')
  const candidate = value as Record<string, unknown>
  const name = candidate.name === undefined ? undefined : String(candidate.name).slice(0, 120)
  const command = candidate.command === undefined ? undefined : String(candidate.command).trim()
  if (command && !/^[0-9a-fA-F][0-9a-fA-F](?:[-\s][0-9a-fA-F]{2}){0,63}$/.test(command)) throw new Error('Invalid command format')
  return { name, command }
}
