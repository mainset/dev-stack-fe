---
name: start-feature
description: Start a new feature or a new stage of one - understand the request, question it, write the plan with its scenarios, then build it test first
argument-hint: '[what to build, for whom and why - a rough draft is fine]'
disable-model-invocation: true
---

Start this work:

$ARGUMENTS

If nothing is written above, ask what to build, for whom and why. The rules are in `AGENTS.md`. You own the result: how it's split, whether it works, whether it's safe.

## 1. Understand the request

It may be a rough draft, with wishes and worries mixed. Take it apart:

- **Who it is for,** and what bothers them today.
- **The result:** that person's path, step by step, until they have what they came for.
- **The first real use:** which app or person of ours tries it first.
- **Must have,** and **not now.** For each "not now": what has to be recorded or left open already, so that adding it later isn't a rewrite.
- **What there will be more of:** products, frameworks, languages, options.
- **The owner's worries:** security, size, breaking other people's projects. Each one becomes a scenario.

What the request doesn't say, look up. What you can't look up, ask in step 3.

## 2. Read

- The docs and decisions that `AGENTS.md` names, and its "Security".
- Who uses this today, and what would break for them.
- The code this will touch, in every repository, and what can be reused.
- `git fetch`, the open branches and worktrees: is someone working on the same files?

Change nothing yet.

## 3. Question and ask

One message:

- **What you would do differently,** and why: a flaw in the idea, a risk, a simpler way, something that already exists.
- **Decisions only the owner can make:** the options, the one you recommend, and what it costs to change it later. What is cheap to change later, decide yourself and write it down.
- **What you need from the owner before you start:** accounts, keys, access.

## 4. Plan

In the chat, not in a file: this repository is public. Once it's agreed, it becomes the description of the pull request.

- **What the user gets,** and what is not in this version.
- **Scenarios:** _Given_ …, _when_ …, _then_ …. The main path, every refusal, every limit, every worry from step 1, and what an attacker would try.
- **Decisions,** with the reason for each.
- **Architecture:** which package and which layer, what is reused, what is exported.
- **Security:** who might attack, what stops them, what they would have if it didn't.
- **Cost:** what it adds to what people download, to a build's time and to what we maintain.
- **For those who use it already:** what breaks, and what they have to do.
- **Stages:** each one useful alone, with its scenarios. They are commits on one branch, and one pull request in each repository. If that is too large to review, propose where to split it.
- **What only the owner can do** (a release, an account), with the exact steps, and before which stage.
- **Later, without a rewrite:** what we expect to add, and where it will fit.

Then stop, and wait until the owner agrees with the plan and its scenarios.

## 5. Build, stage by stage

1. A worktree of your own with a branch from a fresh `origin/main`, in every repository you change, with the same branch name in each. Never work in the main folder: other chats use it too. The command is in `AGENTS.md`, "Contributing".
2. Scenario by scenario: the failing test, the least code that passes, then clean up. Security scenarios aren't left for the end.
3. Split work between agents when the parts don't depend on each other, each in its own worktree. Check their work yourself: read what they changed, run the tests of that, and don't pass on what you haven't seen.
4. Write the docs in the same stage: how to use it, and why it is built this way, in the places `AGENTS.md` names. A decision says what was weighed, and what would make us choose again.
5. When a decision comes up that the plan doesn't have, and it is expensive to change later, ask.
6. After a stage, commit it, stop and report. If the owner asked to go on by yourself, start the next one on the same branch, until something needs the owner. Nothing is merged between stages: that comes once, when all of them are done (`.claude/skills/finish-stage/SKILL.md`).
