---
name: finish-stage
description: Finish the work of a chat - check it, open one pull request in each repository, propose squash or rebase, merge on the owner's word, sync main, clean up
argument-hint: '[squash | rebase]'
disable-model-invocation: true
---

Finish the work we did, in every repository it touched. Arguments: $ARGUMENTS

1. **Check.** Everything `AGENTS.md` lists under "Before a pull request". Of the tests, only those of what changed, never the whole suite; what passed and hasn't changed since isn't run again. Each scenario of the stage has its test. Fix what fails. If you can't, stop here and show the output.
2. **Review the diff** as if someone else wrote it: security, leftovers, code that already existed elsewhere, the rules of `AGENTS.md`. If it touches what "Security" in `AGENTS.md` names, let an agent that didn't write it review it too (in Claude Code: `/security-review`). Nothing private is in the diff, the commits or the pull request.
3. **Update** the docs: how to use it, and what was decided.
4. **Push and open the pull requests,** one in each repository, as the GitHub App `mainset--dev`. Each says what changes for the user, how it was checked, and which scenarios it covers.
5. **Say that it's ready, and wait.** In one message: what is in each pull request, what you would still do (the owner decides now, not after the merge), and how you would merge it:
   - **squash,** the usual way: the pull request becomes one commit;
   - **rebase:** its commits stay, five at most, when each is a change somebody would look for or take back alone.

   Go on without waiting only when `squash` or `rebase` is in the arguments, or when this command is the owner's answer to that message: then merge as you proposed.

6. **Merge** them, the one others depend on first. Stop if there is a conflict with someone else's work.

   ```bash
   git fetch origin && git rebase origin/main

   # Squash: the commits become one. Its title ends with the number: "feat(react): … (#45)".
   # Others who wrote a part of it are named with "Co-authored-by:".
   # Rebase: skip these two, and put the number at the end of each commit's title.
   git reset --soft origin/main
   git commit

   git push --force-with-lease
   gh pr merge <number> --rebase
   ```

   If the rebase brought in changes of others to a package you changed, run its types and `pnpm test:changed` again before the push. After the merge, `git log -1 --format='%an' origin/main` has to name who wrote it, not the app.

7. **Sync.** Pull `main` in each local checkout, and check that it holds everything: `git diff <your branch> origin/main` shows only what others merged. If a checkout has someone's branch or changes, leave it and say so.
8. **Clean up,** on GitHub and here: branches, worktrees, dev servers and containers of this work, with those of your agents. Then `git worktree list` and `git branch -vv` in each repository, for what other chats left behind:
   - **Remove** a worktree and its branch when its pull request is merged (`gh pr list --head <branch> --state merged`), it has no commit that came after the merge, and `git status` in it is empty. It doesn't matter who made it.
   - **Leave, and name in the report,** everything else: work that isn't merged or committed, and a branch without commits or a pull request, because a chat may have just started there.
   - Use `git worktree remove` without `--force`: it refuses when something would be lost.
9. **Report,** short:
   - what works now;
   - what you did not check;
   - what the owner has to do, with the exact steps;
   - what is left, and what you recommend next.

**Don't publish, release or deploy, and don't ask about it:** the owner often starts the next feature first. One line in the report says what is merged and not released yet.
