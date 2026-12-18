#!/bin/bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="$ROOT_DIR/新活動"
SITE_URL="https://new-activity-nine.vercel.app/"
REPO_API="https://api.github.com/repos/gigi0982/activity-record"
COMMIT_MESSAGE="Deploy quick activity sync for 新活動"
RELEASE_FILES=(
  "DEPLOYMENT.md"
  "deploy.sh"
  "vercel.json"
  "部署指南.md"
  "新活動/package.json"
  "新活動/src/app/[site]/quick/actions.ts"
  "新活動/src/app/[site]/quick/page.tsx"
  "新活動/src/app/[site]/fee-settings/actions.ts"
  "新活動/src/app/[site]/fee-settings/page.tsx"
  "新活動/vercel.json"
  "scripts/deploy-new-activity.sh"
)

if [ -z "${GH_TOKEN:-}" ]; then
  echo "❌ GH_TOKEN 未設定，無法推送到 GitHub。"
  exit 1
fi

cd "$ROOT_DIR"

echo "🏗️  Building 新活動..."
npm --prefix "$APP_DIR" run build

echo "📝 Staging release files..."
git add -A -- "${RELEASE_FILES[@]}"

if git diff --cached --quiet; then
  echo "ℹ️  No staged changes for release."
else
  echo "💾 Creating release commit..."
  git -c commit.gpgsign=false commit --no-gpg-sign --no-verify \
    -m "$COMMIT_MESSAGE" \
    -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
fi

CURRENT_SHA="$(git rev-parse HEAD)"
echo "🚀 Pushing commit $CURRENT_SHA to main..."
GIT_TERMINAL_PROMPT=0 git push "https://x-access-token:${GH_TOKEN}@github.com/gigi0982/activity-record.git" "$CURRENT_SHA:refs/heads/main"

echo "⏳ Waiting for Vercel checks..."
VERCEL_STATE=""
for attempt in $(seq 1 30); do
  CHECKS_JSON="$(curl -fsSL \
    -H "Authorization: Bearer $GH_TOKEN" \
    -H "Accept: application/vnd.github+json" \
    "$REPO_API/commits/$CURRENT_SHA/check-runs")"

  VERCEL_STATE="$(CHECKS_JSON="$CHECKS_JSON" node <<'NODE'
const data = JSON.parse(process.env.CHECKS_JSON || '{}');
const vercelChecks = (data.check_runs || []).filter(check => /vercel/i.test(check.name || ''));
if (!vercelChecks.length) {
  process.stdout.write('missing');
  process.exit(0);
}
if (vercelChecks.some(check => check.status !== 'completed')) {
  process.stdout.write('pending');
  process.exit(0);
}
if (vercelChecks.every(check => check.conclusion === 'success')) {
  process.stdout.write('success');
  process.exit(0);
}
process.stdout.write('failure');
NODE
)"

  case "$VERCEL_STATE" in
    success)
      echo "✅ Vercel checks succeeded."
      break
      ;;
    failure)
      echo "❌ Vercel checks failed."
      exit 1
      ;;
    pending|missing)
      sleep 10
      ;;
    *)
      echo "❌ Unknown Vercel check state: $VERCEL_STATE"
      exit 1
      ;;
  esac
done

if [ "$VERCEL_STATE" != "success" ]; then
  echo "❌ Timed out waiting for Vercel checks."
  exit 1
fi

echo "🌐 Waiting for site response..."
HTTP_CODE=""
for attempt in $(seq 1 18); do
  HTTP_CODE="$(curl -s -L -o /dev/null -w "%{http_code}" "$SITE_URL" || true)"
  if [[ "$HTTP_CODE" =~ ^(200|3[0-9][0-9])$ ]]; then
    echo "✅ Site is responding at $SITE_URL [$HTTP_CODE]"
    exit 0
  fi
  sleep 10
done

echo "❌ Site did not become reachable in time. Last status: ${HTTP_CODE:-none}"
exit 1
