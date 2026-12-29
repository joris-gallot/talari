#!/bin/bash
# Packages the app for the web into public/demo/, the live demo the hero frames (lib/demo.ts). Needs nsh, its web
# component and a wasm32 Rust toolchain for talari-native (AGENTS.md, The web demo); CI sets AR and CC itself.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ "$(uname)" == Darwin ]]; then
  export AR_wasm32_unknown_unknown="${AR_wasm32_unknown_unknown:-$HOME/.rustup/toolchains/stable-aarch64-apple-darwin/lib/rustlib/aarch64-apple-darwin/bin/llvm-ar}"
  export CC_wasm32_unknown_unknown="${CC_wasm32_unknown_unknown:-/usr/bin/clang}"
fi
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
nsh package App.tsx --target web --id dev.jorisgallot.talari --out "$out"
rm -rf website/public/demo
mv "$out/Talari" website/public/demo
echo "website/public/demo"
