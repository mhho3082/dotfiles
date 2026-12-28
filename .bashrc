# If not running interactively, don't do anything
[[ $- != *i* ]] && return

# == Base config ==

# Set the command-line editor
if command -v nvim >/dev/null 2>&1; then
  export EDITOR=nvim
  export VISUAL=nvim
elif command -v vim >/dev/null 2>&1; then
  export EDITOR=vim
  export VISUAL=vim
else
  export EDITOR=vi
  export VISUAL=vi
fi

# Set the man pager
if command -v bat >/dev/null 2>&1; then
  export MANPAGER='bat -plman'
elif command -v nvim >/dev/null 2>&1; then
  export MANPAGER='nvim +Man!'
elif command -v vim >/dev/null 2>&1; then
  export MANPAGER='vim -M +MANPAGER -'
else
  export MANPAGER='less -s'
fi

# Check the window size after each command and, if necessary,
# update the values of LINES and COLUMNS.
shopt -s checkwinsize

# If set, the pattern "**" used in a pathname expansion context will
# match all files and zero or more directories and subdirectories.
#shopt -s globstar

# Make less more friendly for non-text input files, see lesspipe(1)
[ -x /usr/bin/lesspipe ] && eval "$(SHELL=/bin/sh lesspipe)"

# limits recursive functions, see 'man bash'
[[ -z "$FUNCNEST" ]] && export FUNCNEST=100

# Change less flags
export LESS="-FMRX"

# Disable "Did you mean ...?" suggestions
# https://askubuntu.com/a/958493
unset command_not_found_handle

# If the server does not understand tmux-256color, use fallback
# https://unix.stackexchange.com/a/574674
if [ "$TERM" = "tmux-256color" ] && ! infocmp -0qU "tmux-256color" >/dev/null 2>&1; then
  export TERM=screen-256color
fi

# fix washed-out colors over SSH
export COLORTERM=truecolor

# Add local bin to PATH
[ -d "$HOME/.local/bin" ] && export PATH="$HOME/.local/bin:$PATH"

# Set GPG's tty to the current one
# https://unix.stackexchange.com/a/724766
export GPG_TTY=$(tty)

# == History ==

# Don't put duplicate lines or lines starting with space in the history.
# See bash(1) for more options
export HISTCONTROL=ignoreboth:erasedups

# For setting history length, see HISTSIZE and HISTFILESIZE in bash(1)
export HISTSIZE=1000
export HISTFILESIZE=2000

# Append to the history file, don't overwrite it
shopt -s histappend

# == Completion ==

# Enable programmable completion features
if ! shopt -oq posix; then
  if [[ -r /usr/share/bash-completion/bash_completion ]]; then
    . /usr/share/bash-completion/bash_completion
  elif [[ -r /etc/bash_completion ]]; then
    . /etc/bash_completion
  fi
fi

# Include some major applications' completions
for app in git; do
  if [[ -r "/usr/share/bash-completion/completions/$app" ]]; then
    . "/usr/share/bash-completion/completions/$app"
  elif [[ -r "/etc/bash_completion.d/$app" ]]; then
    . "/etc/bash_completion.d/$app"
  fi
done

# Also handle aliases that resolve to git
if command -v __git_complete &>/dev/null; then
  for v in g; do
    __git_complete $v __git_main
  done
fi

# == Alias ==

# Enable vi mode
set -o vi

# Handy aliases
alias c='clear'
alias q='exit'
alias e="$EDITOR"
alias v="$VISUAL"
alias g='git'

if command -v trash >/dev/null 2>&1; then
  alias r="trash"
else
  alias r="rm -i"
fi

if command -v eza >/dev/null 2>&1; then
  alias l='eza --all --long --icons --sort=type --git'
  alias ll='eza --all --long --tree --icons --sort=type --git --ignore-glob="CVS|*.*.package|.svn|.git|.hg|node_modules|bower_components|.next|.svelte-kit|venv"'
else
  alias l='ls -AlhF --group-directories-first --color=auto'
  alias ll='tree -CAFa -I "CVS|*.*.package|.svn|.git|.hg|node_modules|bower_components|.next|.svelte-kit|venv" --dirsfirst'
fi

# Change to superuser
alias superuser="sudo -Es"

# == Functions ==

# Password generator
function gen-password {
  LC_ALL=C tr -dc '[:graph:]' </dev/urandom | head -c ${1:-20}
  echo
}

# File manager (open)
function o {
  if command -v open >/dev/null 2>&1; then
    # For macOS
    open "${@:-.}" 2>/dev/null &
    disown
  elif command -v explorer.exe >/dev/null 2>&1; then
    # Open in File Explorer
    # https://stackoverflow.com/q/38086185
    explorer.exe "${@:-.}"
    (($? == 1))
  else
    xdg-open "${@:-.}" 2>/dev/null &
    disown
  fi
}

# Set the AUR helper (variable used only for .bashrc functions)
export AUR_HELPER="paru"

# Only define functions if the AUR helper exists
if command -v "$AUR_HELPER" >/dev/null 2>&1; then
  # Package regexes that may require a reboot
  # Based on https://github.com/endeavouros-team/eos-bash-shared/blob/main/eos-reboot-required.hook
  aur_reboot_pkgs=(
    'amd-ucode'
    'intel-ucode'
    'btrfs-progs'
    'cryptsetup'
    'linux'
    'linux-hardened'
    'linux-lts'
    'linux-zen'
    'linux-rt'
    'linux-rt-lts'
    'linux-firmware\S*'
    'nvidia'
    'nvidia-dkms'
    'nvidia-\S*xx-dkms'
    'nvidia-\S*xx'
    'nvidia-\S*lts-dkms'
    'nvidia\S*-lts'
    'mesa'
    'systemd\S*'
    'wayland'
    'virtualbox-guest-utils'
    'virtualbox-host-dkms'
    'virtualbox-host-modules-arch'
    'egl-wayland'
    'xf86-video-\S*'
    'xorg-server\S*'
    'xorg-fonts\S*'
  )

  # Join the package names with '|' and check word boundaries using space char
  aur_reboot_check="\s($(
    IFS='|'
    echo "${aur_reboot_pkgs[*]}"
  ))(?=\s)"

  # Update the system and reboot if needed
  function aur-update {
    local updates status=0

    if command -v checkupdates >/dev/null 2>&1; then
      updates=$(checkupdates --nocolor | awk '{print $1;}' | tr '\n' ' ')
    else
      "$AUR_HELPER" -Sy
      updates=$("$AUR_HELPER" -Qu --color=never | awk '{print $1;}' | tr '\n' ' ')
    fi

    if [ -z "$updates" ]; then
      echo -e "No updates available."
      return
    fi

    # Warn about required reboot
    local reboot_needed=0
    if echo " $updates " | grep -P "$aur_reboot_check" &>/dev/null; then
      reboot_needed=1
      echo "Packages to update:"
      echo " $updates " | grep -P "$aur_reboot_check" --color=always | xargs
      read -rn1 -p "Reboot likely needed. Proceed with update? [y/N] " answer
      echo
      [[ "$answer" =~ ^[yY]$ ]] || return
    fi

    # Perform upgrade
    "$AUR_HELPER" -Syu
    status="$?"
    if [ $status -eq 0 ]; then
      if [ "$reboot_needed" -eq 1 ]; then
        echo -e "Update successful. rebooting now."
        reboot && return
      else
        echo -e "Update successful. No reboot needed."
      fi
    else
      echo -e "Update failed using $AUR_HELPER. See logs above."
    fi

    # Reload autostart scripts (bootup parts only)
    timeout 1s bash -c '$HOME/.config/autostart/99-display-switch.sh &>/dev/null & $HOME/.config/autostart/99-elecom-huge.sh &>/dev/null & wait'

    return $status
  }

  # Remove orphaned packages
  function aur-autoremove {
    "$AUR_HELPER" -Runs $("$AUR_HELPER" -Qdtq)
  }
fi

# For homebrew / linuxbrew
if command -v brew >/dev/null 2>&1; then
  # Update homebrew
  function brew-update {
    brew update
    brew upgrade
    brew cleanup
    brew doctor
  }
fi

# == Prompt ==

# Optional fast git status prompt via gitstatus.
# Run `gitstatus-install` once to clone it into ~/.gitstatus.
# On machines where this loads really slowly,
# set NO_GIT_PROMPT to any nonempty value to replace the git status segment with `(-)`.
_GITSTATUS_READY=

function _gitstatus_start {
  [[ -n "${_GITSTATUS_READY:-}" ]] && return 0

  local gitstatus_plugin="$HOME/.gitstatus/gitstatus.plugin.sh"
  [[ -r "$gitstatus_plugin" ]] || return 1

  source "$gitstatus_plugin" || return 1
  gitstatus_start -s -1 -u -1 -c -1 -d -1 || return 1
  _GITSTATUS_READY=1
}

function gitstatus-install {
  local gitstatus_dir="$HOME/.gitstatus"
  local gitstatus_plugin="$gitstatus_dir/gitstatus.plugin.sh"

  if [[ -r "$gitstatus_plugin" ]]; then
    _gitstatus_start
    return
  fi

  if [[ -e "$gitstatus_dir" ]]; then
    echo "gitstatus-install: $gitstatus_dir exists but is not a gitstatus checkout" >&2
    return 1
  fi

  git clone --depth=1 https://github.com/romkatv/gitstatus.git "$gitstatus_dir" || return
  _gitstatus_start
}

function bash-git-status {
  local gitstatus_plugin
  git rev-parse --git-dir &>/dev/null || return

  if [[ -n "${NO_GIT_PROMPT:-}" ]]; then
    local S=$'\x01' E=$'\x02'
    local RESET="${S}"$'\033[0m'"${E}"
    local DIM="${S}"$'\033[38;5;242m'"${E}"
    local YELLOW="${S}"$'\033[33m'"${E}"
    echo -e "${YELLOW}(${DIM}(-)${RESET}${YELLOW})${RESET}"
    return
  fi

  gitstatus_plugin="$HOME/.gitstatus/gitstatus.plugin.sh"

  if [[ ! -r "$gitstatus_plugin" ]]; then
    local S=$'\x01' E=$'\x02'
    local RESET="${S}"$'\033[0m'"${E}"
    local DIM="${S}"$'\033[38;5;242m'"${E}"
    local YELLOW="${S}"$'\033[33m'"${E}"
    echo -e "${YELLOW}(${DIM}(?)${RESET}${YELLOW})${RESET}"
    return
  fi

  _gitstatus_start || return

  gitstatus_query -d "$PWD" || return
  [[ "$VCS_STATUS_RESULT" == ok-sync ]] || return

  local S=$'\x01' E=$'\x02'
  local RESET="${S}"$'\033[0m'"${E}"
  local DIM="${S}"$'\033[38;5;242m'"${E}"
  local YELLOW="${S}"$'\033[33m'"${E}"
  local RED="${S}"$'\033[31m'"${E}"
  local GREEN_BOLD="${S}"$'\033[1;32m'"${E}"
  local YELLOW_BOLD="${S}"$'\033[1;33m'"${E}"
  local RED_BOLD="${S}"$'\033[1;31m'"${E}"

  local output=""
  local branch="$VCS_STATUS_LOCAL_BRANCH"
  local remote_branch="$VCS_STATUS_REMOTE_BRANCH"

  if (( VCS_STATUS_COMMITS_AHEAD > 0 )); then
    output+="↑"
  fi
  if (( VCS_STATUS_COMMITS_BEHIND > 0 )); then
    output+="↓"
  fi
  if (( VCS_STATUS_STASHES > 0 )); then
    output+="${DIM}⚑${RESET}"
  fi
  [ -n "$output" ] && output+=" "

  local action="$VCS_STATUS_ACTION"
  [ "$action" = cherry ] && action="cherry-pick"
  [ -n "$action" ] && output+="${DIM}${action}${RESET} "

  if (( VCS_STATUS_NUM_CONFLICTED > 0 )); then
    output+="${RED}✗${RESET} "
  fi

  if [ -n "$remote_branch" ]; then
    output+="${DIM}󰊢 ${RESET}"
    if [ -n "$branch" ] && [ "$remote_branch" != "$branch" ]; then
      output+="${DIM}(${remote_branch})${RESET} "
    fi
  fi

  if [ -n "$branch" ]; then
    output+="${YELLOW}$branch${RESET}"
  elif [ -n "$VCS_STATUS_TAG" ]; then
    output+="${DIM}#${YELLOW}$VCS_STATUS_TAG${RESET}"
  else
    output+="${DIM}@${YELLOW}${VCS_STATUS_COMMIT:0:8}${RESET}"
  fi

  local status_color="" status_symbol=""
  if (( VCS_STATUS_NUM_STAGED > 0 )); then
    if (( VCS_STATUS_NUM_UNTRACKED > 0 )); then
      status_color="$YELLOW_BOLD" && status_symbol="?"
    elif (( VCS_STATUS_NUM_UNSTAGED > 0 )); then
      status_color="$YELLOW_BOLD" && status_symbol="!"
    else
      status_color="$GREEN_BOLD" && status_symbol="+"
    fi
  elif (( VCS_STATUS_NUM_UNTRACKED > 0 )); then
    status_color="$RED_BOLD" && status_symbol="?"
  elif (( VCS_STATUS_NUM_UNSTAGED > 0 )); then
    status_color="$RED_BOLD" && status_symbol="!"
  fi

  if [ -n "$status_symbol" ]; then
    output+=" ${status_color}${status_symbol}${RESET}"
  fi

  echo -e "${YELLOW}(${RESET}${output}${YELLOW})${RESET}"
}

_gitstatus_start >/dev/null 2>&1 || true

function bash-prompt {
  status="$?"

  local RESET="\[\033[0m\]"
  local DIM="\[\033[38;5;242m\]"
  local INVERT="\[\033[7m\]"
  local GREEN="\[\033[32m\]"
  local BLUE="\[\033[34m\]"
  local CYAN="\[\033[36m\]"
  local MAGENTA="\[\033[35m\]"
  local ORANGE="\[\033[38;5;208m\]"
  local RED="\[\033[31m\]"

  PS1=""

  # If the previous command did not add a new line, add it ourselves
  # https://stackoverflow.com/a/20156527
  local curpos
  echo -en "\E[6n"
  IFS=";" read -sdR -a curpos
  if ((curpos[1] != 1)); then
    PS1+="${INVERT}%${RESET}\n"
  fi

  jobs_count=$(jobs -p | wc -l)
  if [ "$jobs_count" -gt 0 ]; then
    PS1+="${CYAN}\133${jobs_count}\135 ${RESET}"
  fi

  if [ -n "$SSH_CLIENT" ] || [ -n "$SSH_TTY" ] || [ -n "$SSH_CONNECTION" ]; then
    local host_color="$ORANGE"
  else
    local host_color="$MAGENTA"
  fi
  PS1+="${GREEN}\u${DIM}@${host_color}\h ${RESET}"

  PS1+="${BLUE}\w ${RESET}"

  local git_status
  git_status="$(bash-git-status)"
  if [ -n "$git_status" ]; then
    PS1+="$git_status "
  fi

  if [ $status -eq 0 ]; then
    PS1+="${DIM}"
  else
    PS1+="${RED}"
  fi
  if [ "$EUID" -eq 0 ]; then
    PS1+="# "
  else
    PS1+="$ "
  fi

  PS1+="${RESET}"
}

# Reset cursor shape to insert mode
export PROMPT_COMMAND='bash-prompt'

# == FZF ==

# Add completion for fzf
if command -v fzf >/dev/null 2>&1; then
  if command -v fd >/dev/null 2>&1; then
    export FZF_DEFAULT_OPTS="--ansi"
    export FZF_DEFAULT_COMMAND="fd --type file --follow --hidden --exclude .git --color=always"
    export FZF_CTRL_T_COMMAND="$FZF_DEFAULT_COMMAND"
  fi

  if command -v bat >/dev/null 2>&1; then
    export FZF_CTRL_T_OPTS="--preview='bat --color=always --style=numbers --line-range=:500 {}'"
  else
    export FZF_CTRL_T_OPTS="--preview='less {}'"
  fi

  eval "$(fzf --bash)"
fi

# == Zoxide ==

# Add completion for zoxide
# https://github.com/ajeetdsouza/zoxide?tab=readme-ov-file#installation
if command -v zoxide >/dev/null 2>&1; then
  eval "$(zoxide init bash)"
fi

# == AI tools ==

# Disable setting terminal titles
export OPENCODE_DISABLE_TERMINAL_TITLE="true"
export CLAUDE_CODE_DISABLE_TERMINAL_TITLE="true"

# == React Native ==

export ANDROID_HOME=$HOME/Android/Sdk
if [ -d "$ANDROID_HOME" ]; then
  export PATH=$PATH:$ANDROID_HOME/emulator
  export PATH=$PATH:$ANDROID_HOME/platform-tools
fi

# == Version managers ==

# == Pyenv ==

# To enable auto-activation of Python virtualenvs
# (when you are likely doing Python-intensive work),
# call pyenv in advance

# Lazy-load pyenv: define a stub that initialises pyenv on first use
if command -v pyenv >/dev/null 2>&1 || [ -d "$HOME/.pyenv" ]; then
  export PYENV_ROOT="${PYENV_ROOT:-$HOME/.pyenv}"
  export PATH="$PYENV_ROOT/bin:$PATH"

  function _pyenv_init {
    unset -f pyenv _pyenv_init
    eval "$(pyenv init --path)"
    eval "$(pyenv init -)"
    if pyenv commands | grep -q "virtualenv-init"; then
      eval "$(pyenv virtualenv-init -)"
    fi
  }

  function pyenv {
    _pyenv_init
    pyenv "$@"
  }
fi
