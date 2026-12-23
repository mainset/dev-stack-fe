# `ms-cli init`

```bash
ms-cli init my-app              # a new React app, in ./my-app
ms-cli init --mode config       # configuration files, in the current folder
```

| Option                      | Meaning                                   |
| --------------------------- | ----------------------------------------- |
| `[appName]`                 | The new app's folder. Required for an app |
| `-m, --mode <type>`         | `application` (default) or `config`       |
| `-p, --path <relativePath>` | Where to create it. Default: `./`         |

- **`application`** creates an app with server rendering, a sample page and its
  test. It stops if the folder already exists.
- **`config`** adds the settings of ESLint, Stylelint, Prettier, commitlint,
  lint-staged, git hooks and Docker, then offers to install what they need. It
  **overwrites** files of the same name.
