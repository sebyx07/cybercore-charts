# Architecture

> established by the developerz.ai maintainer agent for the maintainers of this
> repository from what onboarding read and ran in this repo, then owned by its
> maintainers. Correct it in place; setup never overwrites a page that exists.

`src/charts/` builds SVG charts using shared utilities in `src/utils/`.
Framework adapters in `src/react/` and `src/ember/` use `src/adapters/`. `demo/`
consumes library sources.
