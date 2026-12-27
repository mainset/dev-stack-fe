---
name: ms-finish-stage
description: Finish a stage or all the work of a chat - check it, review it, push it, open or update its pull requests, then wait. On the owner's word squash and merge, update main, clean up
argument-hint: '[merge]'
disable-model-invocation: true
---

Finish the work of this chat, in every repository it touched. Arguments: $ARGUMENTS

The rules are in `AGENTS.md`, "Contributing". This is how to follow them, in three parts. After each part you stop, and the owner decides what comes next:

1. **Publish:** always.
2. **Merge:** when the owner says so, in their own words or with `merge` in the arguments.
3. **Run an action:** only the one the owner asks for.

With `merge`, go on to part 2 without stopping, unless something is left for the owner to decide.

## 1. Publish

1. **Check.** Everything `AGENTS.md` lists under "Before a pull request". Of the tests, only those of what changed; what passed and hasn't changed since isn't run again. Each scenario of the stage has its test. Fix what fails. If you can't, stop here and show the output.
2. **Review it.** Code that only works isn't finished:
   - **It helps the user.** Go their path yourself, from the start to the result. Is it what the plan promised?
   - **It is as good as the rest.** Commit, then follow `.claude/skills/ms-review-code/SKILL.md` for this stage, and after the last one for the whole branch. Don't repeat a review when nothing has changed since.
3. **Update** the docs and the plan, in the places "Plans and docs" in `AGENTS.md` names: what is done, what was decided, what is left. After the last stage, check that every decision is in `docs/`, that the public docs are written, and that what we still want later has a plan of its own. Then delete the plan, in this pull request.
4. **Commit and push** everything, your agents' work too. `git status` is empty in each worktree.
5. **Open the pull request** in each repository, as the GitHub App `mainset--dev`. If the work already has one, update its description. It says what changes for the user, how it was checked, which scenarios it covers, what is done and what is left.
6. **Wait for GitHub's checks,** a few seconds after the push: `gh pr checks <number> --watch`. Fix what fails. "No checks reported" means that they are started by hand there: say so in the report.
7. **Stop, and report,** short:
   - the link to each pull request, and what works now;
   - what the review found: what is fixed, and what the owner has to decide;
   - what you did not check;
   - the small things you would still do: the owner decides now, not after the merge;
   - whether it's ready to merge, or what is left in the plan;
   - what the owner has to do, with the exact steps.

What the owner finds in the review is fixed with new commits in the same pull request. Then do this part again, for what changed.

## 2. Merge

1. **Bring in `main`,** in each repository. Stop if there is a conflict with someone else's work:

   ```bash
   git fetch origin && git merge origin/main
   git push
   ```

   If that brought in changes of others to a package you changed, run everything under "Before a pull request" again, and wait for GitHub's checks.

2. **Squash and merge,** the one others depend on first. Write the text of the commit to a file outside of the repository: what changed for the user and why, in a few lines, and at the end a `Co-authored-by: <name> <address>` for each one who wrote a part of it.

   ```bash
   gh pr merge <number> --squash --match-head-commit "$(git rev-parse HEAD)" \
     --subject "feat(ms-email): … (#<number>)" --body-file <file>
   ```

   If one can't be merged, stop, and say which ones are in and which aren't.

3. **Look at the result.** `git fetch origin && git log -1 origin/main` shows one commit: the app is its author, and who wrote the code is named in its text. `git diff <your branch> origin/main` shows only what others merged.
4. **Update local `main`,** in each main folder: `git merge --ff-only origin/main`. If it isn't on `main` or has changes, leave it and say so.
5. **Clean up,** on GitHub and here: branches, worktrees, dev servers and containers of this work, with those of your agents. Then look at `git worktree list` and `git branch -vv` in each repository, for what other chats left behind:
   - **Remove** a worktree and its branch when its pull request is merged (`gh pr list --head <branch> --state merged`), it has no commit that came after the merge, and `git status` in it is empty. It doesn't matter who made it.
   - **Leave, and name in the report,** everything else: work that isn't merged or committed, and a branch without commits or a pull request, because a chat may have just started there.
   - Use `git worktree remove` without `--force`: it refuses when changes would be lost, but not for files Git ignores. Look at `git status --ignored` first: if there is more than `node_modules`, builds and caches, leave it and name it in the report. The branch needs `git branch -D`: after a squash, Git doesn't see that it's merged.
6. **Stop, and report,** short: what is merged, what was cleaned up and what stayed, what is merged but not out yet, what is left, and what you recommend next.

Don't deploy, publish or release, and don't ask about it: the owner often starts the next feature first.

## 3. Run an action

A deploy, a release, a publish, or a check that is started by hand:

1. Run exactly the one the owner named, from `main` unless they say otherwise. A check runs on the branch of its pull request. If it isn't clear which one or where to, ask. A yes to one isn't a yes to the next.
2. If you aren't allowed to start it, give the owner the exact steps.
3. Watch it to its end, and look at the result: does the page open, does the service answer?
4. Report. If it failed, show the output and what you would do, and don't start it again on your own.
