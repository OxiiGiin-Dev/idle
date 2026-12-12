#!/usr/bin/env bash
# Uploads the builds in desktop/dist to Steam and sets them live on the "beta" branch.
# Needs steamcmd (https://developer.valvesoftware.com/wiki/SteamCMD) and a Steamworks account with build rights.
# Usage: STEAM_USER=yourlogin ./steam/upload.sh
set -euo pipefail
cd "$(dirname "$0")"
: "${STEAM_USER:?Set STEAM_USER to your Steamworks build account}"
steamcmd +login "$STEAM_USER" +run_app_build "$(pwd)/app_build.vdf" +quit
