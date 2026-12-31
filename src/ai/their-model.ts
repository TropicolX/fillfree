import type { Connections } from './connections';

/**
 * The models to try as a connection is made, in the order given but with the one it already uses
 * first: signing in again, as after a restore, keeps the model the person had where it's still
 * offered.
 */
export async function theirsFirst<Model>(
  models: readonly Model[],
  nameOf: (model: Model) => string,
  connections: Pick<Connections, 'list'>,
  id: string,
): Promise<Model[]> {
  const theirs = (await connections.list()).find((connection) => connection.id === id)?.model;
  const isTheirs = (model: Model) => nameOf(model) === theirs;
  return [...models.filter(isTheirs), ...models.filter((model) => !isTheirs(model))];
}
