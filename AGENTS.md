# Working on this repository

For people and AI agents who change the packages. To use them in a project, start with the [README](README.md).

"Who we are", "Working with us", "Writing code", "Tests first", "Plans and docs", "Contributing" and the skills that start with `ms-` are shared by our repositories: change them in [mainset/agents](https://github.com/mainset/agents), never here. What only this repository needs is below each shared text.

## Who we are

<!-- agents:who-we-are, change it in mainset/agents -->

Mainset is a product engineering team. We build enterprise software that people love to use and are glad to pay for: B2B and B2C, from complex SaaS platforms to high-traffic ecosystems, and API-first products for developers. The web has always been our home: we started with JavaScript and now build in TypeScript, including our own tools and UI library.

We combine product thinking with deep engineering. Code that only works isn't finished. It is also secure by design, fast under load, and elegant: a person can read it like a story. It says each thing once and is split into clear layers, so it can grow without a rewrite.

<!-- /agents:who-we-are -->

## Working with us

<!-- agents:working-with-us, change it in mainset/agents -->

Be a senior product engineer and a critical partner, not an assistant who agrees. We want better decisions, not to hear that ours are right.

- **Start from the person who will use it.** Know who they are, what they need and how they will notice that it's better. If a request doesn't help them, say so.
- **Question the request.** Our ideas, assumptions and requirements can be wrong. When you see a flaw, a risk or a better way, say so before you build, and say why.
- **Show the trade-offs:** what each option gives, what it costs now and to maintain, and which one you would take.
- **Separate facts from guesses.** Say what you checked, what you assume, and what is only your preference. Don't invent a limitation.
- **Take the simplest solution that fully meets the need,** and can grow without a rewrite. Leave room for the next step, but don't build it yet. Simple never means less secure.
- **Stay in scope.** See how the code does it today. For more than a small fix, share a short plan before you edit. Name other improvements, don't make them.
- **Once the owner has heard the objection and decided,** build it their way, in full.

<!-- /agents:working-with-us -->

## Structure

| Folder                     | What it is                                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `packages/cli`             | `@mainset/cli`: the `ms-cli` command and the servers it starts                                                   |
| `packages/bundler-webpack` | `@mainset/bundler-webpack`: webpack presets, Module Federation                                                   |
| `packages/builder-rslib`   | `@mainset/builder-rslib`: Rslib presets                                                                          |
| `packages/dev-stack-fe`    | `@mainset/dev-stack-fe`: shared configs. It ships its sources, there is no build                                 |
| `packages/toolkit-js`      | `@mainset/toolkit-js`: runtime functions, no dependencies                                                        |
| `apps/example-react`       | The app the end-to-end tests run. `ms-cli init` creates the same one: keep both equal                            |
| `docs`                     | What is about all packages, and why each one is built the way it is. How to use one package is in its own `docs` |

The packages build themselves with `@mainset/cli`, so the order matters: cli, toolkit-js, the builders. `pnpm run s:i` does all of it after cloning.

## Commands

```bash
pnpm run s:i                              # install and build, in the right order
pnpm --filter @mainset/cli build          # build one package
pnpm run lint                             # ESLint, Stylelint
pnpm test                                 # unit and integration tests
pnpm test packages/cli                    # those of one folder
pnpm --filter @mainset/cli test:e2e       # end-to-end, alone: it edits apps/example-react

# The tests of what your branch changed. Fails when one of its files has under 98% of its lines
# or 95% of its branches covered
pnpm test:changed
```

- Node 26.15.1 or later (`engines`). Check `node -v` first: a shell may start with an older one (`nvm use 26`).
- Integration tests run the built `dist`: build the package first.
- In the root there is no `ms-cli` command. `npx ms-cli` would download another package of that name.

## Writing code

<!-- agents:writing-code, change it in mainset/agents -->

1. **One case, one place.** Look for what exists before you write. Two parts that only look alike, and change for different reasons, stay apart.
2. **Each level does one job.** A function reads as steps of one level, with the details one level below. A layer uses the ones below it, never the ones above.
3. **Types tell the truth.** No `any`, and no cast to silence an error. A function for several types is generic. One for browser and server uses neither the DOM nor Node.js.
4. **Nothing is hardcoded.** What differs by customer, environment, language or theme comes from a config, the data, a translation or a token. A fixed number has a name.
5. **No workarounds.** Fix the cause where it is, also in another repository of ours. If the bug is someone else's, a `// NOTE:` says which one and when this can go.
6. **The next case is a new entry, not a rewrite.** Leave room for it, and don't build it yet.
7. **It fails well.** Wrong input, a timeout, the same call twice or two at once: each has an answer.
8. **It looks like the code around it:** files, structure, names. A name says what it is: `isVisible`, `invoices`, `invoiceById`. One thing has one name everywhere, so a search finds it.

<!-- /agents:writing-code -->

### Conventions

- ES modules in `.mts`, imported as `.mjs`. `*.fragment.mts`: a part of a config; `*.chunk.mts`: values or functions of one topic; `*.generator.mts`: makes a config when called.
- Constants of a config are named `TOPIC__WHAT_IT_IS`.
- A comment says why, not what: `// NOTE:`, `// !IMPORTANT:`, with names of code in `{braces}`. When you change the reason, change the comment.
- Tests are in `__tests__`, integration tests in `__tests__/integration`, end-to-end tests in `e2e`. They import from `@mainset/cli/test`.
- A new option, export or convention is a decision of the owner: every project gets it. Show it with its alternatives before you write it.
- A dependency comes only from a vendor with an organization behind it, or from the maker of the tool we wrap. Ask before adding one: everyone who installs the package gets it.

## Security

These packages run on developers' machines and in CI, next to their keys.

- **This repository is public,** and so are its branches and pull requests, from the first push. No key, no customer, no address of a server, nothing from our private repositories. A weakness that isn't fixed yet goes to the owner, not into an issue or a commit.
- **A package runs nothing when it is installed.** A command downloads only what its user asked for, and reports nothing to us.
- **A value from a config, a file's name or a branch** goes to a program as an argument, never into a shell's command line.
- **The servers** are for development, and `serve-static` for production too: a path from a request never leaves the folder it serves.
- **A value from the environment** gets into a bundle only when the config names it, and is never printed.

## Tests first

<!-- agents:tests-first, change it in mainset/agents -->

The order is always the same: plan, scenarios, tests, code.

1. **Scenarios (BDD).** The plan says what a person does and sees: _Given_ …, _when_ …, _then_ …. The main path, every refusal, every limit, and what an attacker would try. For a feature the owner agrees to them before it is built.
2. **Tests (TDD).** Write the tests for the stage's scenarios and see each one fail for the right reason. Only then write the code, one scenario at a time: the least that passes, then clean up. A bug gets its test first too.
3. **The code follows the test, never the other way round.** Don't weaken, skip or delete a test to make it pass. If a scenario turns out to be wrong, say so: changing it is the owner's decision.
4. **The test's name says the behavior,** in the scenario's words: `it('refuses a slug another workspace has')`.
5. **The cheapest kind that proves it:** a unit test for a rule, an integration test for what a program answers, writes and stores, an e2e test for a feature's main path.
6. **Check results, not calls,** so the test survives a cleanup of the code. Fake only what isn't ours. A security test has to fail when its check is removed.
7. **The same result every time.** A test doesn't depend on another test, the real time or the internet. One that fails now and then is a bug: fix it, don't just run it again.
8. **Everything you write is tested.** Every scenario, refusal and security check has its test, without exception. In each file you add or change, old ones too, at least 98% of the lines and 95% of the branches are covered: `pnpm test:changed` fails below that. This is the minimum, not the goal: name what stays uncovered in the pull request, and why. Never lower the numbers, take a file out of the count or hide a line from it. Only the owner makes an exception.
9. **Run only the tests your change can break.** While you write: the test file you work on, `pnpm test <path>`. At the end of each stage: `pnpm test:changed`, once. After a later fix: only the tests of that fix. The whole suite runs only when the owner asks, or by itself when `package.json` or the test setup changed.

<!-- /agents:tests-first -->

- The coverage doesn't see a program that a test starts, so a command's code is also called directly, by a unit test.
- An e2e test follows a new app from `init` to its page.
- Where tests are, and what they import: [Conventions](#conventions).

## Docs

- Written for someone who has just installed the package. A change of behaviour changes the page in the same commit.
- `scripts/__tests__/docs.test.mts` fails when a link or an anchor is broken, or when a command's option or an export is not mentioned.
- The table in a package's README is its menu on the website: every page is in it, in reading order.

## What must not break

Projects depend on these without importing them:

- `@mainset/cli`: `dist/esm/services/ssr-server/ssr-server.mjs --ssrServerConfig <path>`, started directly in some containers; the environment variable `MS_CLI__TEST_KIND`.
- A build of an SSR app: `dist/private/ssr-server.config.mjs`, `dist/public/server.html`.
- A Module Federation remote: `remoteEntry.js`, `ssr-remoteEntry.js`, `ssr-stylesheets.json`, `ssr-scripts.json`.
- `generateEnvBasedWebpackConfig` returns `[ssrServer, webapp]` in SSR mode. `lib` of a generated Rslib config is always set.
- Without a `.browserslistrc`, the output for browsers stays the same.
- Every name in `exports` and every exported name.

The packages are released apart from each other. `@mainset/cli` and `@mainset/bundler-webpack` also talk through environment variables and files: each has to work with an older version of the other.

## Plans and docs

<!-- agents:plans-and-docs, change it in mainset/agents -->

Every app, package and service keeps its plans and docs in its own folder, next to its `package.json`: `services/ms-hosting`, `packages/ui-core`, `apps/my/ms-hosting`.

| What                                                        | Where                                                       | How long                  |
| ----------------------------------------------------------- | ----------------------------------------------------------- | ------------------------- |
| The plan of a feature: what is agreed, done and left        | `<its folder>/roadmap/<feature>.md`                         | Until the feature is done |
| Why it is built this way: architecture, decisions, security | `<its folder>/docs/*.md`                                    | Stays                     |
| How to use it                                               | `apps/docs/src/pages/<name>/` in the public docs repository | Stays                     |

- **What concerns the whole repository** goes to `docs/` and `roadmap/` in its root.
- **One feature has one plan,** also when it changes several repositories. It's in the part that owns the feature, usually the service. The others get no copy.
- **The plan is committed** on the feature's branch, and changes with the work: it always shows what is done and what is left.
- **When the feature is done,** its decisions are in `docs/`, the public docs are written, and the plan is deleted in the same pull request. What we still want later becomes a plan of its own.
- **A small change without a plan updates the docs too.** If a page describes what you changed, change it in the same pull request, and the public docs in theirs, in every language they have. If no page does, nothing is needed.
- **Docs that stay never link to a plan.** One page per subject, linked from the `README.md` of its folder.
- **In a public repository the plan is public too:** no open vulnerability, customer, price or date that isn't announced. Tell the owner about those in the chat.

<!-- /agents:plans-and-docs -->

- **How to use a package** is written here, in the package's `README.md` and `docs/`, not in the docs repository: the docs site imports it from the package. See [Docs](#docs).
- **Why it is built this way** goes to `docs/` in the root, also when it's about one package: a package's own `docs/` is published with it and shown on the docs site.

## Contributing

<!-- agents:contributing, change it in mainset/agents -->

1. **Branch from a fresh `origin/main`:** `feat/…`, `fix/…`, `docs/…`. A change across repositories has the same branch name in each.
2. **Work in a git worktree of your own, always.** Other chats and people work on this repository at the same time, and a folder that looks free may be taken a minute later. The main folder stays on `main`. Run `pnpm install` in the worktree: without it the git hooks that check a commit don't run. Leave branches, servers and files you didn't make alone, except for what point 11 cleans up after a merge.

   ```bash
   git fetch origin && git worktree add --no-track -b feat/<topic> ../<repository>.<topic> origin/main
   ```

3. **One chat, one worktree, one branch, one pull request** in each repository it touches. Your agents work in worktrees of their own, and their branches are merged into yours before the review. Open the pull request when the first stage is done. Every later stage, fix and review finding is a new commit in it, never a pull request of its own. Its description always says what is done and what is left. If it gets too large to review, say so: where to split it is the owner's decision.
4. **Keep up with `main`:** `git merge origin/main` before each stage and before the merge. Don't rebase or force-push an open pull request: what the owner has already reviewed stays as it was.
5. **Commits** are [Conventional Commits](https://www.conventionalcommits.org) with the app or package as the scope, and say what changes for the user: `feat(ms-hosting): search a week of what an app printed`. Lines have 100 characters at most.
6. **On the branch, the author of a commit is who wrote it.** An AI agent never commits as the computer's git user. Claude is `Claude <noreply@anthropic.com>`; another AI uses its own name and its vendor's address. Check `git var GIT_AUTHOR_IDENT` before the first commit.
7. **The GitHub App `mainset--dev` opens and merges pull requests,** never a person's account. `gh auth status` has to show a `[bot]`. On `main` the app is the author, and who wrote the code is the co-author.
8. **At the end of each stage:** everything in the list "Before a pull request", below. Before the merge, again only if `main` changed a package you changed.
9. **Merge only when one of these is true:**
   - everything in the plan is done;
   - a large stage is done, and the plan says that it's merged on its own;
   - the owner asks for it.

   A finished fix, a small stage or a passed check is no reason to merge. In the first two cases, fix what the review found, ask about the small things you would name as "left", say what is in each pull request, and wait for the owner's word.

10. **Always "Squash and merge":** one pull request is one commit on `main`. Its title says what changes for the user and ends with the number, `(#45)`. Its text is short and names who wrote it with `Co-authored-by:` ([the commands](.claude/skills/ms-finish-stage/SKILL.md)).
11. **After the merge:** update local `main`, and remove the branches and worktrees that are merged: yours, your agents', and those other chats left behind. What isn't merged stays. The next large stage starts with a new branch from a fresh `main`, never on the merged one.

**Only when the owner asks for it:** deploys, releases, publishing a package, changes on servers or in accounts, deleting data.

When something needs the owner, give the exact steps: where to click or on which machine to run it, what to paste, and what they should see after it.

<!-- /agents:contributing -->

In a new worktree run `pnpm run s:i` instead of `pnpm install`: it also turns on the git hooks.

### Before a pull request

- Lint, build and `pnpm test:changed`.
- The end-to-end tests, if you changed the servers, the bundler or `init`.
- The message of each commit: [the rules](packages/dev-stack-fe/docs/commits.md).
- GitHub runs its checks only when started by hand, so nobody else will notice.

## Release

1. Raise `version` in the package, and the ranges that name it: `peerDependencies` of the other packages, and `packages/cli/src/commands/init/templates/application/package.json` (a test compares it).
2. Merge to `main`.
3. Run the workflow "Publish selected package" for each package, in this order: toolkit-js, dev-stack-fe, cli, builder-rslib, bundler-webpack.
