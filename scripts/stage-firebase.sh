#!/bin/sh
set -eu

# Publish only the files used by this site.
cd "$(dirname "$0")/.."
rm -rf firebase-public
mkdir -p firebase-public
cp index.html field.js controls.js firebase-public/
