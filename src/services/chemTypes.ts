export type ChemType = 'developer' | 'fixer';
export type ChemProcessMode = 'bw' | 'color' | 'neutral';

export interface StoredChem {
  id: string;
  name: string;
  type: ChemType;
  processMode: ChemProcessMode;
  mixDate: number;
  expirationDate: number | null;
  rollCount: number;
  maxRolls: number | null;
  notes: string;
  createdAt: number;
}

export function matchesDeveloper(chem: StoredChem, recipe: Pick<import('./recipe').DevRecipe, 'developer' | 'processMode'>) {
  const key = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
  return chem.type === 'developer' && key(chem.name) === key(recipe.developer) &&
    (chem.processMode === 'neutral' || chem.processMode === recipe.processMode);
}

export function batchLabel(chem: StoredChem) {
  const date = (time: number) => new Date(time).toLocaleDateString();
  const remaining = chem.maxRolls === null ? 'capacity unknown' : `${Math.max(0, chem.maxRolls - chem.rollCount)} rolls left`;
  const expiry = chem.expirationDate === null ? 'expiry unknown' :
    `${chem.expirationDate < Date.now() ? 'expired' : 'expires'} ${date(chem.expirationDate)}`;
  return `${chem.name} · mixed ${date(chem.mixDate)} · ${remaining} · ${expiry} · #${chem.id.slice(-6)}`;
}
