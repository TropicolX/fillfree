import { besideTheApplication } from './fill/actions';
import { snapshotOf, type Field } from './snapshot/fields';
import type { ElementIds } from './snapshot/ids';

/** The questions under `root`, where those beside the application say so (`apart`). */
export function fieldsOf(root: Document | Element, ids: ElementIds): Field[] {
  const beside = besideTheApplication(root);
  return snapshotOf(root, ids).map((field) => {
    const control = ids.elementOf(field.id);
    return control !== undefined && beside(control) ? { ...field, apart: true as const } : field;
  });
}
