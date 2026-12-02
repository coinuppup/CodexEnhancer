#!/bin/zsh
set -eu
cd "${0:A:h}"
app_dir=$(/usr/bin/osascript -l JavaScript -e 'ObjC.import("AppKit"); const url=$.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier("com.openai.codex"); url.isNil() ? "" : ObjC.unwrap(url.path)' 2>/dev/null) || app_dir=''
for runtime in "${commands[node]:-}" "${app_dir:+$app_dir/Contents/Resources/node}" /opt/homebrew/bin/node /usr/local/bin/node; do
  [[ -x "$runtime" ]] || continue
  "$runtime" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' || continue
  if [[ -z "${CE_CODEX_CLI:-}" && -x "$app_dir/Contents/Resources/codex-cli/bin/codex" ]]; then
    export CE_CODEX_CLI="$app_dir/Contents/Resources/codex-cli/bin/codex"
  fi
  exec "$runtime" compat/launch-config.mjs --interactive
done
print -u2 '需要 Node.js 22 或更高版本。安装后再次双击启动器。'
/usr/bin/osascript -e 'display alert "CodexEnhancer" message "请安装 Node.js 22.13 或更高版本，然后再次双击启动器。"'
exit 1
