# Pi Agent Config and Extensions

This directory holds the Pi agent config and extensions that get copied into `~/.pi/agent/`.

## Type-Checking an Extension

These extensions import Pi packages from the installed Pi distribution, so `tsc` needs to see Pi's `node_modules` tree. The simplest way to check one file is to run it from a temporary directory with Pi's dependencies symlinked in:

```bash
tmpdir=$(mktemp -d)
mkdir -p "$tmpdir/project"
ln -s /usr/lib/node_modules/pi/node_modules "$tmpdir/project/node_modules"
cp pi/agent/extensions/poe/index.ts "$tmpdir/project/index.ts"
cd "$tmpdir/project" && tsc --noEmit --module nodenext --moduleResolution nodenext --target esnext --skipLibCheck --types node index.ts
```

To check a different extension, replace the copied filepath in the `cp` command.

If you want to check several extensions, repeat the `tsc` step for each file.
