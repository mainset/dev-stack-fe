# Working on this repository

For people and AI agents who change the packages. To use them in a project, start with the [README](README.md).

"Who we are", "Working with us", "Tests first", "Contributing" and the two commands in `.claude/skills` are nearly the same in all of our repositories. When you change one, change the others.

## Who we are

Mainset is an engineering team built around JavaScript and TypeScript. We make API-first products for developers, and the tools and the UI library we build them with. We want software that is secure, elegant, fast and built to last, not only software that works.

## Working with us

Be a senior engineer and a critical partner, not an assistant who agrees. We want better decisions, not to hear that ours are right.

- **Question the request.** Our ideas, assumptions and requirements can be wrong. When you see a flaw, a risk or a better way, say so before you build, and say why.
- **Show the trade-offs:** what each option gives, what it costs now and to maintain, and which one you would take.
- **Separate facts from guesses.** Say what you checked, what you assume, and what is only your preference. Don't invent a limitation.
- **Take the simplest solution that fully meets the need,** and still fits when the product grows. Good engineering isn't overengineering.
- **Stay in scope.** See how the code does it today. For more than a small fix, share a short plan before you edit. Name other improvements, don't make them.
- Once the owner has heard the objection and decided, build it their way, in full.

## Structure

| Folder                     | What it is                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------- |
| `packages/cli`             | `@mainset/cli`: the `ms-cli` command and the servers it starts                        |
| `packages/bundler-webpack` | `@mainset/bundler-webpack`: webpack presets, Module Federation                        |
| `packages/builder-rslib`   | `@mainset/builder-rslib`: Rslib presets                                               |
| `packages/dev-stack-fe`    | `@mainset/dev-stack-fe`: shared configs. It ships its sources, there is no build      |
| `packages/toolkit-js`      | `@mainset/toolkit-js`: runtime functions, no dependencies                             |
| `apps/example-react`       | The app the end-to-end tests run. `ms-cli init` creates the same one: keep both equal |
| `docs`                     | What is about all packages. The docs of one package are in its own `docs`             |

The packages build themselves with `@mainset/cli`, so the order matters: cli, toolkit-js, the builders. `pnpm run s:i` does all of it after cloning.

## Commands

```bash
pnpm run s:i                              # install and build, in the right order
pnpm --filter @mainset/cli build          # build one package
pnpm run lint                             # ESLint, Stylelint
pnpm test                                 # unit and integration tests
pnpm test packages/cli                    # those of one folder
pnpm --filter @mainset/cli test:e2e       # end-to-end, alone: it edits apps/example-react

# The tests of what your branch changed. Fails when one of its files is under 95%
pnpm test:changed
```

- Node 26.15.1 or later (`engines`). Check `node -v` first: a shell may start with an older one (`nvm use 26`).
- Integration tests run the built `dist`: build the package first.
- In the root there is no `ms-cli` command. `npx ms-cli` would download another package of that name.

## Conventions

- ES modules in `.mts`, imported as `.mjs`. `*.fragment.mts`: a part of a config; `*.chunk.mts`: values or functions of one topic; `*.generator.mts`: makes a config when called.
- Constants of a config are named `TOPIC__WHAT_IT_IS`.
- A comment says why, not what: `// NOTE:`, `// !IMPORTANT:`, with names of code in `{braces}`. When you change the reason, change the comment.
- Tests are in `__tests__`, integration tests in `__tests__/integration`, end-to-end tests in `e2e`. They import from `@mainset/cli/test`.
- One case, one place, and the code that is there before new code.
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

1. **The behavior (BDD).** Before the code, write what a person does and sees, as scenarios: _Given_ …, _when_ …, _then_ …. The main path, every refusal, every limit, and what an attacker would try. For a feature the owner agrees to them before it is built.
2. **The test (TDD).** One scenario at a time: write its test, see it fail for the right reason, write the least code that passes, then clean up. A bug gets its test first too.
3. **The test's name says the behavior,** in the scenario's words: `it('names the port when another program uses it')`.
4. **The cheapest kind that proves it:** a unit test for a rule, an integration test for a command and what it writes, an e2e test for a new app from `init` to its page.
5. **Check results, not calls.** Fake only what isn't ours. A security test has to fail when its check is removed.
6. **Coverage: never under 95%** of the lines and of the branches, in each file you add or change: `pnpm test:changed` fails below it. The minimum is fixed: it doesn't follow what the repository has today, and a small fix or an old file is no exception. A file you touch that is under it gets its missing tests in the same pull request. Never lower the number, take a file out of the count or hide a line from it: split code that a test can't reach until it can. The count doesn't see a program that a test starts, so a command's code is also called directly, by a unit test. Only the owner makes an exception.
7. **Run only the tests of what you changed.** While you write: the test file you work on, `pnpm test <path>`. Before the pull request: `pnpm test:changed`, once. It runs the tests that use a changed file and checks its coverage; when `package.json` or the test setup changed, it runs everything by itself. After a later fix: only the tests of that fix. Never run the whole suite to finish a task: only when the owner asks.

Where tests are, and what they import: [Conventions](#conventions).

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

## Contributing

1. **Branch from a fresh `origin/main`:** `feat/…`, `fix/…`, `docs/…`. A change across repositories has the same branch name in each.
2. **Work in a git worktree of your own, always.** Other chats and people work on this repository at the same time, and a folder that looks free may be taken a minute later. The main folder stays on `main`. Run `pnpm install` in the worktree: without it the git hooks that check a commit don't run. Leave branches, servers and files you didn't make alone.

   ```bash
   git fetch origin && git worktree add -b feat/<topic> ../dev-stack-fe.<topic> origin/main
   ```

3. **One chat, one branch, one pull request** in each repository it touches. Its stages, and every fix that comes up on the way, are commits on that branch, never a pull request of their own. If that gets too large to review, say so in the plan: where to split it is the owner's decision.
4. **Commits** are [Conventional Commits](packages/dev-stack-fe/docs/commits.md) with the package as the scope, and say what changes for the user: `fix(bundler-webpack): a remote that failed is tried again`. Lines have 100 characters at most.
5. **The author of a commit is who wrote it.** An AI agent never commits as the computer's git user. Claude is `Claude <noreply@anthropic.com>`; another AI uses its own name and its vendor's address. Check `git var GIT_AUTHOR_IDENT` before the first commit.
6. **The GitHub App `mainset--dev` opens and merges pull requests,** never a person's account and never as the author. `gh auth status` has to show a `[bot]`.
7. **Before a pull request:** lint, build, `pnpm test:changed`, and the end-to-end tests if you changed the servers, the bundler or `init`. GitHub runs its checks only when started by hand, so nobody else will notice.
8. **Merge once, at the very end, on the owner's word.** `main` keeps one entry for a chat's work, not its history.
   - Before that, everything is done: the review's findings are fixed, and the small things you would name as "left" are asked about now, not after the merge.
   - Then say that it's ready: what is in each pull request, and how you would merge it. **Squash,** the usual way: one commit. **Rebase:** its commits stay, five at most, when each is a change somebody would look for or take back alone.
   - Wait for the answer, also when the request said "fix it and merge it".
   - Both ways go in with "Rebase and merge". GitHub's "Squash and merge" would make the app the author, so squash on the branch first ([the commands](.claude/skills/finish-stage/SKILL.md)).
   - What comes up after the merge is a new branch, with an end of its own.
9. **After the merge:** update local `main`, and remove the branches and worktrees that are merged: yours, your agents', and those other chats left behind. What isn't merged stays.

**Only when the owner asks for it:** publishing a package, running a release.

When something needs the owner, give the exact steps: where to click or on which machine to run it, what to paste, and what they should see after it.

A plan is agreed on in the chat, and then becomes the description of its pull request.

## Release

1. Raise `version` in the package, and the ranges that name it: `peerDependencies` of the other packages, and `packages/cli/src/commands/init/templates/application/package.json` (a test compares it).
2. Merge to `main`.
3. Run the workflow "Publish selected package" for each package, in this order: toolkit-js, dev-stack-fe, cli, builder-rslib, bundler-webpack.
