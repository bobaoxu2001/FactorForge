#!/usr/bin/env bash
# Run only after the verified commit has been published to the review branch.
set -euo pipefail
branch=${1:?review branch required}
title=${2:?title required}
body=${3:?body required}

existing=$(gh pr list --base main --head "$branch" --state open --json number --jq '.[0].number // empty')
if [[ -n "$existing" ]]; then
  gh pr edit "$existing" --title "$title" --body "$body"
elif result=$(gh pr create --base main --head "$branch" --title "$title" --body "$body" 2>&1); then
  printf '%s\n' "$result"
elif [[ "$result" == *"GitHub Actions is not permitted to create or approve pull requests (createPullRequest)"* ]]; then
  # Some repositories allow a branch push but prohibit PR creation by Actions.
  # Hand off the exact diff for review without elevating the token or merging.
  repo="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY"
  diff="$repo/compare/$(git rev-parse HEAD^)...$(git rev-parse HEAD)"
  echo "::warning::GitHub Actions cannot open a PR. Review the verified snapshot before merging. $diff"
  {
    echo "### Snapshot ready for manual review"
    echo
    echo "GitHub Actions cannot open a pull request in this repository."
    echo "The verified update remains on the review branch. Main is unchanged."
    echo
    echo "[Inspect the verified commit]($diff) · [Open a review]($repo/compare/main...$branch?expand=1)"
    echo
    printf '%s\n' "$body"
  } >> "$GITHUB_STEP_SUMMARY"
else
  printf '%s\n' "$result" >&2
  exit 1
fi
