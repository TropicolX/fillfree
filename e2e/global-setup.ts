import { startFixtureServer } from './server';

export default async function globalSetup(): Promise<() => Promise<void>> {
  const server = await startFixtureServer();
  return () =>
    new Promise<void>((done, fail) => {
      server.close((error) => {
        if (error) fail(error);
        else done();
      });
    });
}
