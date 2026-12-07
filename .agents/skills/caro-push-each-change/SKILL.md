---
name: caro-push-each-change
description: Commit and push each independently finished change, including small fixes, while implementing any part of a request in the C-Ca-Ro repository.
---

# Push each completed Caro change

Apply this workflow whenever a user request adds or edits project files in the Caro repository, including code, tests, configuration and documentation. The project owner has authorized normal pushes for this workflow to `D1vine-xyz/C-Ca-Ro` on GitHub. Follow any newer instruction about scope, branch or whether to push.

1. Check the worktree, active branch and remote. Confirm `origin` points to `D1vine-xyz/C-Ca-Ro`. Use the branch the user requested, or the current project branch. In a detached worktree, use a named `codex/` branch when no destination was requested. Keep unrelated edits outside the commit. If they overlap the same file, stage only the hunks that belong to the completed change.
2. Before editing, identify the smallest parts that can be completed and checked independently. Give each part its own checkpoint, including a one-line fix or a separate change in a file already edited by an earlier part of the same prompt. Run the smallest relevant check and inspect the staged diff. Combine edits only when they depend on each other for the checkpoint to work. Give each commit a short, specific Vietnamese title.
3. Push that commit to `origin` before implementing the next part of the same prompt. Confirm GitHub received the commit on the intended branch. Apply the same sequence to each subsequent part. Before reporting the task complete, push any remaining task commit immediately and verify that all its commits are on the intended GitHub branch. A request that produces zero repo changes needs zero commits.
4. If the push is rejected, inspect the cause. Reconcile upstream work without rewriting published history or overwriting user changes. When authentication, permissions or a branch conflict still blocks the push, preserve the local commit and report its hash and the blocker. Use normal Git and platform approval rules throughout.
