export type RoastLevel = "Friendly" | "Medium" | "Savage";
export type RoastOutcome = "caught" | "wrongAccuser" | "survivor" | "tell";
export interface RoastVariables { name: string; ms: number; accuser: string }

export function formatRoast(template: string, variables: RoastVariables): string {
  return template.replace(/\{(name|ms|accuser)\}/g, (_placeholder, key: keyof RoastVariables) => String(variables[key]));
}

export function selectRoast(templates: string[], index: number, variables: RoastVariables): string {
  if (templates.length === 0) return "The room has a new mystery.";
  const normalized = ((index % templates.length) + templates.length) % templates.length;
  return formatRoast(templates[normalized], variables);
}
