---
name: ms-start-feature
description: Start a new feature or a new stage of one - understand the request, question it, write the plan with its scenarios, then build it test first
argument-hint: '[what to build, for whom and why - a rough draft is fine]'
disable-model-invocation: true
---

Start this work:

$ARGUMENTS

If nothing is written above, ask what to build, for whom and why. The rules are in `AGENTS.md`. You own the result: how it's split, whether it works, whether it's safe, and whether it's as good as the best products of its kind.

## 1. Understand the request

It may be a rough draft, with wishes and worries mixed. Take it apart:

- **Who it is for,** and what bothers them today.
- **The result:** that person's path, step by step, until they have what they came for.
- **The first real use:** which app or person of ours tries it first.
- **Must have,** and **not now.** For each "not now": what has to be recorded or left open already, so that adding it later isn't a rewrite. (No payments yet, but usage is measured from the first day.)
- **What there will be more of:** providers, products, languages, servers, frameworks, options.
- **The owner's worries:** money, security, reputation, breaking what people already use. Each one becomes a scenario.

What the request doesn't say, look up. What you can't look up, ask in step 3.

## 2. Read

- The plans, the docs and the decisions in the places that "Plans and docs" in `AGENTS.md` names. Is there already a plan for this? Then go on with that one.
- The security rules that `AGENTS.md` has or names.
- Who uses this today, and what would break for them.
- The code this will touch, in every repository, and what can be reused.
- How the best products of this kind solve it, and what the industry's standards say.
- `git fetch`, the open branches and worktrees: is someone working on the same files?

Change nothing yet.

## 3. Question and ask

One message:

- **What you would do differently,** and why: a flaw in the idea, a risk, a simpler way, something that already exists.
- **Decisions only the owner can make:** the options, the one you recommend, and what it costs to change it later. What is cheap to change later, decide yourself and write it down.
- **What you need from the owner before you start:** accounts, keys, access.

Go on when the answers are there. If there is nothing to ask, say so and go on.

## 4. Plan

Make the worktree and the branch, as "Contributing" in `AGENTS.md` says. Write the plan to the file that "Plans and docs" names:

- **Progress,** at the top: a list of the stages with a checkbox for each, and what is waiting for the owner.
- **What the user gets,** and what is not in this version.
- **Scenarios:** _Given_ …, _when_ …, _then_ …. The main path, every refusal, every limit, every worry from step 1, and what an attacker would try.
- **Decisions,** with the reason for each.
- **Architecture:** which repository, package and layer, what is reused, what is exported or goes to a shared package.
- **Security:** who might attack, what stops them, what they would have if it didn't.
- **Cost:** what it adds to our bills, to what people download, to a build's time and to what we maintain. What we measure, and what stops someone who abuses it.
- **For those who use it already:** what breaks, and what they have to do.
- **Stages:** each one useful alone, with its scenarios. They are commits on one branch, and one pull request in each repository. If that is too large to review, propose where to split it, and say which stage is merged on its own.
- **Docs:** which pages in `docs/` and in the public docs are new or change.
- **What only the owner can do** (an account, a release), with the exact steps, and before which stage.
- **Later, without a rewrite:** what we expect to add, and where it will fit.

Commit it. In the chat, give a short summary with a link to the file, then stop and wait until the owner agrees with the plan and its scenarios. A small feature has a short plan: the scenarios, the decisions and the progress are enough.

## 5. Build, stage by stage

1. Work in the worktree of the plan. Every other repository you change gets one too, with the same branch name. Never work in the main folder: other chats use it too.
2. First the tests of the stage's scenarios, each one seen to fail. Then the code, scenario by scenario: the least that passes, then clean up. Security scenarios aren't left for the end.
3. Split work between agents when the parts don't depend on each other, each in its own worktree. Check their work yourself: read what they changed, run the tests of that, and don't pass on what you haven't seen.
4. In the same stage, write in `docs/` why it is built this way. A decision says what was weighed, and what would make us choose again.
5. Update the plan in the same commits: what is done, what is left, what was decided on the way. When a decision comes up that the plan doesn't have, and it is expensive to change later, ask.
6. After a stage, run the checks under "Before a pull request", commit it, review it (`.claude/skills/ms-review-code/SKILL.md`), and push it with the fixes. The first one opens the pull request; each later one updates its description: what is done and what is left. Then stop and report. If the owner asked to go on by yourself, bring in `main` and start the next stage on the same branch, until something needs the owner.
7. When the last stage is done, write the public docs: how to use it, in every language they have. A stage that people can use before that gets its part of them with its own merge.

How to finish, when it's merged, and when the plan is deleted: `.claude/skills/ms-finish-stage/SKILL.md`.
