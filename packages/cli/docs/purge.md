# `ms-cli purge`

Removes generated folders, in the current folder and everything below it.

```bash
ms-cli purge                        # node_modules and dist
ms-cli purge --target dist          # dist only
```

| Option                 | Meaning                                                     |
| ---------------------- | ----------------------------------------------------------- |
| `-t, --target <types>` | `node_modules`, `dist`, or both with a comma. Default: both |

A `dist` folder inside `node_modules` is never removed on its own.
