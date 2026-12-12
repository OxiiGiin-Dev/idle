# Steam beta release

The desktop build wraps the same game files as the web version in Electron and adds a save file that Steam Cloud syncs, Steam achievements, fullscreen and a single game window.

## What's in the repo

| Path | What it is |
|---|---|
| `desktop/` | Electron app: `main.js` (window, save file, Steam), `preload.js` (bridge to the game), `package.json` (build settings) |
| `desktop/steam_appid.txt` | Your Steam App ID. It's `480` (Valve's test app) until you have your own. |
| `desktop/build/icon.png` | App icon (1024×1024) |
| `steam/` | SteamPipe build scripts (`app_build.vdf`, one depot file per OS) and `upload.sh` |
| `steam/achievements.csv` | Every achievement with the API name Steam needs. Regenerate with `npm run achievements` in `desktop/`. |
| `.github/workflows/desktop.yml` | Builds Windows, macOS and Linux versions on GitHub. Run it from the Actions tab. |

## Build and try it

On your own computer, with Node.js 20 or newer:

```
cd desktop
npm install
npm start          # runs the game in a desktop window
npm run dist       # builds an unpacked app in desktop/dist/
```

Or open the repo's **Actions** tab, pick **Desktop builds** and press **Run workflow**. Each OS build appears under the run's Artifacts.

F11 or Alt+Enter toggles fullscreen. Saves go to:

- Windows: `%APPDATA%\Runestone Idle\saves\runestone.json`
- macOS: `~/Library/Application Support/Runestone Idle/saves/runestone.json`
- Linux: `~/.config/Runestone Idle/saves/runestone.json`

The game also keeps its normal browser save, and loads whichever of the two is newer.

## Steamworks setup (things only you can do)

1. **Steamworks account.** Sign up at partner.steamgames.com, complete the tax and bank forms, and pay the app fee ($100 per game).
2. **App ID.** Put your new App ID in `desktop/steam_appid.txt` and in `steam/app_build.vdf` (`APP_ID_HERE`).
3. **Depots.** In Steamworks, under SteamPipe › Depots, make one depot each for Windows, macOS and Linux. Put their IDs in `steam/app_build.vdf` and the three `depot_*.vdf` files.
4. **Launch options.** Under Installation › General:
   - Windows: `Runestone Idle.exe`
   - macOS: `Runestone Idle.app`
   - Linux: `runestone-idle`
5. **Steam Cloud.** Under Steam Cloud, set the byte quota to 50 MB and 10 files. Add Auto-Cloud root paths:
   - Windows: `WinAppDataRoaming` › `Runestone Idle/saves`, pattern `*.json`
   - macOS: `MacAppSupport` › `Runestone Idle/saves`, pattern `*.json`
   - Linux: `LinuxXdgConfigHome` › `Runestone Idle/saves`, pattern `*.json`
6. **Achievements.** Under Stats & Achievements, add each row of `steam/achievements.csv`. The API name must match the `api_name` column exactly. Icons are ready in `steam/achievement_icons/`: `<api_name>.png` is the unlocked icon and `<api_name>_locked.png` the locked one (64×64). Publish the changes.
7. **Beta branch.** Under SteamPipe › Builds, create a branch called `beta`. Give it a password if the beta is closed, or hand out keys (Request Steam Product Keys) to testers.
8. **Upload.** Install steamcmd, build with `npm run dist` (or download the GitHub builds into `desktop/dist/`), then run `STEAM_USER=yourlogin ./steam/upload.sh`. The build goes live on the `beta` branch.

## Store page assets

Ready-made placeholders are in `steam/store/`: every capsule size, the library hero, the logo, a community icon, and five 1920×1080 screenshots of real gameplay. They're drawn from the game's own art. The title uses Cardo as a stand-in for the game's IM Fell English SC font. Swap in commissioned art before a public launch if you want something richer.

## Store page assets Steam asks for

| Asset | Size |
|---|---|
| Header capsule | 920 × 430 |
| Small capsule | 462 × 174 |
| Main capsule | 1232 × 706 |
| Vertical capsule | 748 × 896 |
| Page background | 1438 × 810 (optional) |
| Library capsule | 600 × 900 |
| Library hero | 3840 × 1240 |
| Library logo | 1280 × 720 (transparent) |
| Screenshots | at least 5, 1920 × 1080 |
| App icon | 184 × 184 |

Steam reviews the store page and the build before either goes public. That usually takes a few working days. A new account must also wait 30 days before its first release.

## Notes

- **macOS** builds aren't signed or notarized, so macOS warns players when they open the game. That's fine for a closed beta. A public release needs an Apple Developer account ($99 a year) and signing settings in `desktop/package.json`.
- **Steam Deck** should work, since the game is mouse and touch driven. Check it once on a Deck before applying for "Verified".
- **Steam overlay** uses `steamworks.js`. If the overlay doesn't show on Windows, launch through Steam rather than running the .exe directly.
