import { findPlantedInstructions, type PlantedInstruction } from '../../ai/planted-instructions';
import type { Step } from '../../engine/plan';

/**
 * The lines written for an AI in a form's own words as the panel reads them (SPEC 2.4; DESIGN 6,
 * "Lines written for an AI"): its questions, the groups they're in, their hints and their
 * choices, each said once however many fields share it. Found in code, as nothing of the page
 * need have gone to their AI.
 */
export function plantedOnForm(steps: readonly Step[]): PlantedInstruction[] {
  const words = new Set<string>();
  for (const { field } of steps) {
    for (const said of [
      field.group,
      field.label,
      field.hint,
      ...field.options.map(({ label }) => label),
    ]) {
      if (said !== '') words.add(said);
    }
  }
  return findPlantedInstructions([{ source: 'the application', text: [...words].join('\n') }]);
}
