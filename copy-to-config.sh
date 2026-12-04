#!/usr/bin/env bash

RESET=$(tput sgr0)
DIM=$(tput setaf 242)

# The dir where default configs go
# https://unix.stackexchange.com/a/537531
config_dir=${XDG_CONFIG_HOME:-~/.config}
mkdir -p "$config_dir"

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

# Get all Git files in this repo
# https://stackoverflow.com/a/9429887
dotfiles=$(git ls-files | grep -Ev $(
  IFS='|'
  echo "${ignore_patterns[*]}"
))

# Get the real path of a file, handling Darwin differences
resolve_path() {
  if command -v greadlink &>/dev/null; then
    greadlink -m $@
  else
    readlink -m $@
  fi
}

# Map tracked files to their on-disk destination
config_path_for() {
  local dotfile=$1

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

# Copy executable attribute
copy_chmod() {
  local src=$1
  local dst=$2

  if [[ -f $src && -x $src && -f $dst && ! -x $dst ]]; then
    echo "${DIM}Making $dst executable...${RESET}"
    chmod +x "$dst"
  fi
}

# Show diff (if needed) and ask for confirmation to copy
diff_and_ask() {
  local src=$1
  local dst=$2

  # Ask user for confirmation
  if [[ -f "$dst" ]]; then
    # Show diff first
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
    # Copy file from source to destination,
    # creating necessary dirs if needed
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

# For every file in this repo
for dotfile in $dotfiles; do
  # If the file is not found (deleted from filesystem, but not `git rm` yet), skip it
  # Use red output to alert user to handle the Git issues
  if [[ ! -f $dotfile ]]; then
    echo "${DIM}Cannot find $dotfile (likely deleted), skipping...${RESET}"

    continue
  fi

  config_file=$(config_path_for "$dotfile")

  # No need to handle unmodified files (execpt executable attribute)
  if [[ -f "$config_file" ]] && cmp -s "$dotfile" "$config_file"; then
    # Make necessary files executable (for unmodified files)
    copy_chmod $dotfile $config_file

    continue
  fi

  diff_and_ask "$dotfile" "$config_file"

  # Make necessary files executable (for newly created / modified files)
  copy_chmod $dotfile $config_file
done

# Re-configure Git username and email if needed
if [ -n "$git_username" ] || [ -n "$git_email" ] || [ -n "$git_signingkey" ]; then
  echo "${DIM}Re-configuring your Git user settings...${RESET}"
  [ -n "$git_username" ] && git config --global user.name "$git_username" || true
  [ -n "$git_email" ] && git config --global user.email "$git_email" || true
  [ -n "$git_signingkey" ] && git config --global user.signingkey "$git_signingkey" || true
fi
