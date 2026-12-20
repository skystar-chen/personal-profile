#!/usr/bin/env bash
# 为 main 分支配置保护规则（前端部署门控）：
# 禁止直接 push，必须经 Pull Request 合并，且三个 CI 状态检查全部通过后才允许合并。
# 这样 EdgeOne Makers 只会在 CI 全绿后、PR 合并推送到 main 时才触发前端部署。
#
# 用法（需仓库管理员在本机执行一次，gh 需已登录）：
#   gh auth login
#   bash scripts/setup-branch-protection.sh
#
# 注意：必需状态检查名称必须与 .github/workflows/ci.yml 中三个 job 的 name 完全一致，
# 修改 ci.yml 的 job name 时须同步修改本脚本并重新执行。

set -euo pipefail

REPO="${REPO:-skystar-chen/personal-profile}"
BRANCH="${BRANCH:-main}"

# 与 .github/workflows/ci.yml 的 job name 一一对应
REQUIRED_CHECKS='[
  "Lint & Format (repo-wide)",
  "Web (typecheck / stylelint / build)",
  "Server (typecheck / build / smoke)"
]'

if ! command -v gh >/dev/null 2>&1; then
  echo "[branch-protection] 未找到 gh CLI，请先安装：https://cli.github.com/" >&2
  exit 1
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "[branch-protection] gh 未登录，请先执行 gh auth login 并登录有仓库管理员权限的账号" >&2
  exit 1
fi

echo "[branch-protection] 配置 $REPO 的 $BRANCH 分支保护..."

PAYLOAD=$(cat <<EOF
{
  "required_status_checks": {
    "strict": true,
    "checks": [
      { "context": "Lint & Format (repo-wide)" },
      { "context": "Web (typecheck / stylelint / build)" },
      { "context": "Server (typecheck / build / smoke)" }
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": false,
    "require_code_owner_reviews": false,
    "required_approving_review_count": 0
  },
  "restrictions": null,
  "required_linear_history": false,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
EOF
)

# 校验 JSON 格式（有 python3 时）
if command -v python3 >/dev/null 2>&1; then
  printf '%s' "$PAYLOAD" | python3 -m json.tool >/dev/null
fi

gh api --method PUT "repos/$REPO/branches/$BRANCH/protection" \
  --input - <<<"$PAYLOAD" >/dev/null

echo "[branch-protection] 配置成功：$BRANCH 已禁止直接 push，必须 PR 合并且以下检查通过："
printf '%s\n' "$REQUIRED_CHECKS"
