#!/usr/bin/env bash

RESET=$(tput sgr0)
DIM=$(tput setaf 242)

is_windows() {
  case "$(uname -s 2>/dev/null)" in
    MINGW*|MSYS*|CYGWIN*) return 0 ;;
  esac

  [[ ${OS:-} == Windows_NT ]]
}

path_from_env() {
  local path=${1:-}

  [ -n "$path" ] || return 1

  if command -v cygpath >/dev/null 2>&1; then
    cygpath -u "$path"
  else
    printf '%s\n' "$path"
  fi
}

# Get the real path of a file, handling platform differences
resolve_path() {
  if command -v greadlink &>/dev/null; then
    greadlink -m "$@"
  else
    readlink -m "$@"
  fi
}

# The dir where default configs go
# https://unix.stackexchange.com/a/537531
config_dir=${XDG_CONFIG_HOME:-~/.config}
config_dir=$(resolve_path "$config_dir")
mkdir -p "$config_dir"

if is_windows; then
  windows_home_dir=$(path_from_env "${USERPROFILE:-$HOME}")
  windows_roaming_appdata=$(path_from_env "${APPDATA:-$windows_home_dir/AppData/Roaming}")
  windows_local_appdata=$(path_from_env "${LOCALAPPDATA:-$windows_home_dir/AppData/Local}")
  windows_home_dir=$(resolve_path "$windows_home_dir")
  windows_roaming_appdata=$(resolve_path "$windows_roaming_appdata")
  windows_local_appdata=$(resolve_path "$windows_local_appdata")
fi

# Regex patterns to ignore
ignore_patterns=(
  ".gitignore"
  "copy-to-config.*"
  "README.*"
  ".stylua.*"
  "makefile"
  "vimium-options.json"
  "enhancer-for-youtube-options.json"
  # auth.json` and session logs stay local and are intentionally not tracked;
  # the Poe client ID in the extension is checked in because it is not a secret.
  "pi/agent/auth.json"
  "pi/agent/sessions/"
)

# Get all files in this repo, including untracked additions
list_repo_files() {
  if command -v fd &>/dev/null; then
    fd --hidden --no-ignore --exclude .git --type f
  else
    find . \
      \( -path './.git' -o -path './.git/*' \) -prune -o \
      -type f -print \
      | sed 's#^\./##'
  fi
}

dotfiles=$(list_repo_files \
  | grep -Ev $(
    IFS='|'
    echo "${ignore_patterns[*]}"
  ))

# Map dotfiles to their on-disk destination
config_path_for() {
  local dotfile=$1

  if is_windows; then
    case "$dotfile" in
      nvim/*)
        # Neovim on Windows uses %LOCALAPPDATA%\nvim by default.
        resolve_path "${windows_local_appdata}/nvim/${dotfile#nvim/}"
        return
        ;;
      gh/*)
        # gh uses %AppData%\GitHub CLI on Windows when XDG_CONFIG_HOME is unset.
        resolve_path "${windows_roaming_appdata}/GitHub CLI/${dotfile#gh/}"
        return
        ;;
      wezterm/wezterm.lua)
        # WezTerm on Windows keeps its config in the home directory.
        resolve_path "${windows_home_dir}/.wezterm.lua"
        return
        ;;
      .vimrc)
        # Vim on Windows reads _vimrc from the home dir.
        resolve_path "${windows_home_dir}/_vimrc"
        return
        ;;
      .gvimrc)
        resolve_path "${windows_home_dir}/_gvimrc"
        return
        ;;
    esac
  fi

  case "$dotfile" in
    pi/agent/*)
      resolve_path "${HOME}/.pi/agent/${dotfile#pi/agent/}"
      ;;
    *)
      if [[ $dotfile != *"/"* ]]; then
        # Copy files that don't use XDG_CONFIG_HOME (indicated by not being in its own dir inside the repo, eg `.bashrc`) to ~/
        resolve_path "${HOME}/${dotfile}"
      else
        resolve_path "${config_dir}/${dotfile}"
      fi
      ;;
  esac
}

copy_chmod() {
  local src=$1
  local dst=$2

  if [[ -f $src && -x $src && -f $dst && ! -x $dst ]]; then
    echo "${DIM}Making $dst executable...${RESET}"
    chmod +x "$dst"
  fi
}

diff_and_ask() {
  local src=$1
  local dst=$2

  if [[ -f "$dst" ]]; then
    if command -v delta &>/dev/null; then
      delta "$dst" "$src"
    else
      diff "$dst" "$src" --color=always | less -FRX
    fi
  fi
  action_name=$([[ -f "$dst" ]] && echo "overwrite" || echo "create")
  read -n1 -p "${DIM}Do you want to ${action_name} ${RESET}${dst}${DIM}? [y/N] ${RESET}" answer
  echo

  if [[ "$answer" =~ ^[yY]$ ]]; then
    echo "${DIM}Copying $src to $dst...${RESET}"
    mkdir -p $(dirname "$dst")
    cp "$src" "$dst"
  else
    echo "${DIM}Skipping $src...${RESET}"
  fi
}

# Preserve current Git username and email
git_username=$(git config --global user.name)
git_email=$(git config --global user.email)
git_signingkey=$(git config --global user.signingkey)
if [ -n "$git_username" ] || [ -n "$git_email" ] || [ -n "$git_signingkey" ]; then
  echo "${DIM}Moving your current Git user settings aside...${RESET}"
  git config --global --unset user.name
  git config --global --unset user.email
  git config --global --unset user.signingkey
fi

# For every dotfile in this repo
for dotfile in $dotfiles; do
  config_file=$(config_path_for "$dotfile")

  if [[ -f "$config_file" ]] && cmp -s "$dotfile" "$config_file"; then
    copy_chmod $dotfile $config_file

    continue
  fi

  diff_and_ask "$dotfile" "$config_file"

  copy_chmod $dotfile $config_file
done

# Re-configure Git username and email if needed
if [ -n "$git_username" ] || [ -n "$git_email" ] || [ -n "$git_signingkey" ]; then
  echo "${DIM}Re-configuring your Git user settings...${RESET}"
  [ -n "$git_username" ] && git config --global user.name "$git_username" || true
  [ -n "$git_email" ] && git config --global user.email "$git_email" || true
  [ -n "$git_signingkey" ] && git config --global user.signingkey "$git_signingkey" || true
fi
