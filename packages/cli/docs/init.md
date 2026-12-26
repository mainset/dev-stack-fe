# `ms-cli init`

Creates a new React app, or adds the configuration files of the code quality tools and Docker to a project.

```bash
npx @mainset/cli init my-app           # a new app, in ./my-app
npx @mainset/cli init --mode config    # configuration files, in the current folder
```

| Option                      | Type                           | Default           | Meaning                                                                         |
| --------------------------- | ------------------------------ | ----------------- | ------------------------------------------------------------------------------- |
| `[appName]`                 | text                           | none              | The folder to create. Required for an app; optional with `--mode config`        |
| `-m, --mode <type>`         | `application` or `config`      | `application`     | What to create                                                                  |
| `-p, --path <relativePath>` | path                           | `./`              | The folder to create it in                                                      |
| `-y, --yes`                 | flag                           | off               | `config`: install the packages without asking                                   |
| `--no-install`              | flag                           | off               | `config`: only write the files, and print the install command                   |
| `--package-manager <name>`  | `npm`, `pnpm`, `yarn` or `bun` | the project's own | `config`: what to install with                                                  |
| `--keep-existing`           | flag                           | off               | `config`: keep the files the project already has. Without it, they are replaced |

The project's package manager is found by its lockfile, in the folder or in one above it. Without a lockfile it is the one that runs the command, or npm.

The last four options do nothing in `application` mode.

## Create an app

```bash
npx @mainset/cli init my-app
cd my-app
cp .env.example .env
npm install
npm run dev
```

The app is at http://localhost:3000. The command stops if the folder exists.

| File                             | What it is                                                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| `package.json`                   | Scripts: `dev`, `build`, `serve` (the same with `:csr` for client rendering), `lint`, `test` |
| `src/index.ssr.ts`               | The browser's entry with server rendering                                                    |
| `src/index.csr.ts`               | The browser's entry with client rendering                                                    |
| `src/index.template.html`        | The page's HTML                                                                              |
| `src/pages/Home`                 | A page, its styles and its test                                                              |
| `config/ssr-server.config.mts`   | [How pages are rendered on the server](./ssr-server.md)                                      |
| `config/proxy.config.mjs`        | [Requests forwarded to an API](./proxy.md)                                                   |
| `config/serve-static.config.mjs` | [The server of a client-rendered build](./production.md#the-static-server)                   |
| `.env.example`                   | The variables the app reads. Copy it to `.env`                                               |

The app has no `.gitignore` and no lint config yet. Run `npx @mainset/cli init --mode config` in its folder to add them. `npm run lint` fails without them.

## Add the configuration files

`--mode config` writes these files:

| File                                          | For                                                                        |
| --------------------------------------------- | -------------------------------------------------------------------------- |
| `eslint.config.mjs`, `stylelint.config.mjs`   | [`ms-cli lint`](./lint.md)                                                 |
| `prettier.config.mjs`, `.prettierignore`      | Prettier, which ESLint runs too                                            |
| `commitlint.config.mjs`, `.husky/commit-msg`  | The format of commit messages                                              |
| `lint-staged.config.mjs`, `.husky/pre-commit` | Formats the files you commit                                               |
| `Dockerfile`, `.dockerignore`, `compose.yaml` | Images of a pnpm monorepo: [change them to fit](./production.md#docker)    |
| `.gitignore`                                  | Leaves out `node_modules`, `dist`, test reports, `.npmrc` and `.env` files |
| `AGENTS.md`, `CLAUDE.md`                      | Tell AI agents where these docs are                                        |

> [!WARNING]
> Files with the same name are replaced, `.gitignore` and `Dockerfile` too. Commit first, or use `--keep-existing`. `AGENTS.md` and `CLAUDE.md` are never replaced.

Then it asks whether to install what the files need: `@mainset/dev-stack-fe`, `@mainset/cli`, `@commitlint/cli`, `cross-env`, `eslint`, `husky`, `lint-staged`, `prettier` and `stylelint`, as `devDependencies`.

### Turn on the Git hooks

Git runs the hooks only after husky has set them up. The command reminds you, unless `package.json` has a `prepare` script:

```bash
npm pkg set scripts.prepare="husky || true"
npm run prepare
```

`|| true` is for installs without `devDependencies`, as in a [Docker image](./production.md#docker): they run `prepare` too, and have no husky.

What they check: [Commits](../../dev-stack-fe/docs/commits.md).

## Recipes

### Run it with nobody to answer

In CI, in a script or run by an AI agent, there is nobody to answer. The command then writes the files, prints the install command and ends. Add `--yes` to install too:

```bash
npx @mainset/cli init --mode config --yes --package-manager pnpm --keep-existing
```

### Create it somewhere else

```bash
npx @mainset/cli init web --path ./apps                 # an app, in ./apps/web
npx @mainset/cli init --mode config --path ./packages/a # config files, in ./packages/a
```

## Common mistakes

| You see                                       | Why                                         | What to do                                              |
| --------------------------------------------- | ------------------------------------------- | ------------------------------------------------------- |
| `the app needs a name: ms-cli init <appName>` | No name, and the mode is `application`      | Add a name, or `--mode config`                          |
| `"…" already exists.`                         | An app is never written over a folder       | Choose another name, or remove the folder               |
| `failed to install the dependencies.`         | The package manager failed, see its message | The files are written. Run the printed command yourself |
