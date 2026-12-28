// Loaded before every unit test (bunfig.toml [test] preload). Ember ships its `@ember/*` modules
// inside ember-source; apps get the mapping from their build, the tests of the Ember adapter here.
import { plugin } from 'bun';

plugin({
  name: 'ember-modules',
  setup(build) {
    build.onResolve({ filter: /^@ember\// }, ({ path }) => ({
      path: Bun.resolveSync(`ember-source/${path}/index.js`, import.meta.dir),
    }));
  },
});
