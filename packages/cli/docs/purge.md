# `ms-cli purge`

Removes the folders that installing and building create, in the current folder and everything below it.

```bash
ms-cli purge                  # node_modules and dist
ms-cli purge --target dist    # dist only
```

| Option                 | Type                                         | Default | Meaning                 |
| ---------------------- | -------------------------------------------- | ------- | ----------------------- |
| `-t, --target <types>` | `node_modules`, `dist`, or both with a comma | both    | Which folders to remove |

It asks nothing, and prints every folder it removes. Run it in the root of a monorepo to clean all of its packages.

What it leaves alone:

- a `dist` inside `node_modules`: it belongs to a dependency
- anything inside `.git`
- folders behind a symbolic link

## Recipes

### Install everything again

After `ms-cli purge` the CLI is gone too, if it was installed in this project:

```bash
npx @mainset/cli purge
npm install
```

## Common mistakes

| You see                                   | Why                                             | What to do                                    |
| ----------------------------------------- | ----------------------------------------------- | --------------------------------------------- |
| `Allowed choices are node_modules, dist.` | Another folder in `--target`                    | Only these two can be removed                 |
| A `dist` folder you wrote by hand is gone | Every folder with that name is taken as a build | Restore it from Git, and give it another name |
