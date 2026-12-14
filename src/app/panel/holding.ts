import type { PanelServices } from './seen';

/** The panel's services that ask the person's AI something. */
export type AiServices = Pick<
  PanelServices,
  'stories' | 'views' | 'ways' | 'sort' | 'match' | 'hooks' | 'site' | 'webSearch' | 'write' | 'two'
>;

/**
 * The panel's services that ask the person's AI something, held while `held` says so: for an
 * application whose employer asks for no AI, until they choose to use theirs (SPEC 2.4; DESIGN 6,
 * "An employer that asks for no AI"). Held, nothing reaches their AI, and the panel works as it
 * does with none: no card drafts and the story card hears nothing, as `canHear` says; an opinion
 * card gets no views, nor a how-you-work card ways of working; no question is sorted or matched to
 * an answer kept before; the posting's hooks are read in code alone; and neither the company's
 * site nor a web search is offered, nor read where one was offered before.
 */
export function holding(
  held: () => boolean,
  { stories, views, ways, sort, match, hooks, site, webSearch, write, two }: AiServices,
): AiServices {
  const hear = stories?.hear;
  return {
    ...(stories === undefined
      ? {}
      : {
          stories: {
            ...stories,
            asking: async () => {
              const asking = await stories.asking();
              return held() ? { ...asking, canHear: false } : asking;
            },
            ...(hear === undefined
              ? {}
              : {
                  hear: (words, told, application) =>
                    held() ? Promise.resolve([]) : hear(words, told, application),
                }),
          },
        }),
    ...(views === undefined
      ? {}
      : {
          views: (question, application) =>
            held() ? Promise.resolve([]) : views(question, application),
        }),
    ...(ways === undefined
      ? {}
      : {
          ways: (question, application) =>
            held() ? Promise.resolve({ does: [], uses: [] }) : ways(question, application),
        }),
    ...(sort === undefined
      ? {}
      : {
          sort: (question, application) =>
            held() ? Promise.resolve(undefined) : sort(question, application),
        }),
    ...(match === undefined
      ? {}
      : {
          match: (now, earlier, application) =>
            held() ? Promise.resolve(new Map()) : match(now, earlier, application),
        }),
    ...(hooks === undefined
      ? {}
      : { hooks: (address, application) => hooks(address, application, { withAi: !held() }) }),
    ...(site === undefined
      ? {}
      : {
          site: {
            find: (address) => (held() ? Promise.resolve(undefined) : site.find(address)),
            read: (address, application) =>
              held() ? Promise.resolve({ read: false }) : site.read(address, application),
          },
        }),
    ...(webSearch === undefined
      ? {}
      : {
          webSearch: {
            find: (address) => (held() ? Promise.resolve(undefined) : webSearch.find(address)),
            run: (address, application) =>
              held() ? Promise.resolve({ read: false }) : webSearch.run(address, application),
          },
        }),
    ...(write === undefined
      ? {}
      : {
          write: (answering, asked) =>
            held() ? Promise.resolve(undefined) : write(answering, asked),
        }),
    ...(two === undefined
      ? {}
      : {
          two: {
            ...two,
            write: (answering, versions, asked) =>
              held() ? Promise.resolve(undefined) : two.write(answering, versions, asked),
          },
        }),
  };
}
