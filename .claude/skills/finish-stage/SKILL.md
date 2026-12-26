---
name: finish-stage
description: Finish a feature or a stage - check it, push every repository, open and merge the pull requests, sync main, clean up, say what is left
argument-hint: '[no-merge]'
disable-model-invocation: true
---

Finish the work we did, in every repository it touched. Arguments: $ARGUMENTS

1. **Check.** Everything `AGENTS.md` lists under "Before a pull request". Each scenario of the stage has its test. Fix what fails. If you can't, stop here and show the output.
2. **Review the diff** as if someone else wrote it: security, leftovers, code that already existed elsewhere, the rules of `AGENTS.md`. If it touches what "Security" in `AGENTS.md` names, let an agent that didn't write it review it too (in Claude Code: `/security-review`). Nothing private is in the diff, the commits or the pull request.
3. **Update** the docs: how to use it, and what was decided.
4. **Push and open the pull requests,** in all the repositories, as the GitHub App `mainset--dev`. Each says what changes for the user, how it was checked, and which scenarios it covers.
5. **Merge** them, the one others depend on first. With `no-merge`, stop after step 4 and report. Stop if there is a conflict with someone else's work.

   ```bash
   git fetch origin && git rebase origin/main

   # A feature only: its commits become one. Its title ends with the number: "feat(react): … (#45)".
   # Others who wrote a part of it are named with "Co-authored-by:".
   # Skip these two for bug fixes: each of them (five at most) stays a commit of its own.
   git reset --soft origin/main
   git commit

   git push --force-with-lease
   gh pr merge <number> --rebase
   ```

   If the rebase brought in changes of others, run the checks again before the push. After the merge, `git log -1 --format='%an' origin/main` has to name who wrote it, not the app.

6. **Sync.** Pull `main` in each local checkout, and check that it holds everything: `git diff <your branch> origin/main` shows only what others merged. If a checkout has someone's branch or changes, leave it and say so.
7. **Clean up** what is left from the work, on GitHub and here: merged branches, worktrees, agents' branches, dev servers, containers. If something isn't yours, or holds work that isn't merged, leave it and name it.
8. **Report,** short:
   - what works now;
   - what you did not check;
   - what the owner has to do, with the exact steps;
   - what is left, and what you recommend next.

**Don't publish, release or deploy, and don't ask about it:** the owner often starts the next feature first. One line in the report says what is merged and not released yet.
