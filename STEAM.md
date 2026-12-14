# Steam beta release

The desktop build wraps the same game files as the web version in Electron and adds:

- a save file that Steam Cloud syncs, saved again the moment the player quits
- hourly local backups (last 24) with a Restore button in Options, and automatic recovery if the save file is ever damaged
- Steam achievements, rich presence ("Training Woodcutting (level 54)" in the friends list) and the Steam overlay
- fullscreen (F11, Alt+Enter, or Options), with an option to always start fullscreen; the window remembers its size and place
- controller and Steam Deck support (D-pad/stick to move, A to press, B to go back, LB/RB for tabs) and keyboard shortcuts
- a log file for bug reports (Options › Log folder), and a crashed page reloads itself instead of going blank
- fonts bundled for offline play, with their licenses, and THIRD_PARTY_NOTICES.txt next to the game
- a game started outside Steam relaunches through Steam once you have a real App ID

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

The game also keeps its normal browser save, and loads whichever of the two is newer. Backups go in `backups/` and the log in `logs/`, next to `saves/` (neither is synced to Steam Cloud).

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
6. **Achievements.** Under Stats & Achievements, add each row of `steam/achievements.csv`. The API name must match the `api_name` column exactly. Rows with `hidden` set to 1 are secret achievements: tick **Hidden** for them, so Steam shows only "Hidden achievement" until a player unlocks one. Icons are ready in `steam/achievement_icons/`: `<api_name>.png` is the unlocked icon and `<api_name>_locked.png` the locked one (64×64). Publish the changes.
7. **Rich presence.** Under Community › Rich Presence, upload `steam/rich_presence_english.vdf`. Without it the friends list just shows "Runestone Idle".
8. **Controller.** Under Application › Steam Input, pick "Gamepad" as the default configuration (the game reads a standard gamepad). On Steam Deck the touchscreen also works as a mouse.
9. **Beta branch.** Under SteamPipe › Builds, create a branch called `beta`. Give it a password if the beta is closed, or hand out keys (Request Steam Product Keys) to testers.
10. **Upload.** Install steamcmd, build with `npm run dist` (or download the GitHub builds into `desktop/dist/`), then run `STEAM_USER=yourlogin ./steam/upload.sh`. The build goes live on the `beta` branch.
11. **Keeper's Ledger DLC.** Under your app's DLC section, create a DLC called "Keeper's Ledger" and set its price. Put its App ID in `desktop/dlc.json` (`"tracker": 1234560`) and rebuild. The game asks Steam whether the player owns it and unlocks the Ledger page if so. The DLC needs no depot of its own, because the feature already ships in the base game and only unlocks. While `dlc.json` still says 0, dev builds (`npm start`) unlock the Ledger so you can test it; packaged builds keep it locked.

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

## Testing on real Steam (with App ID 480 before you have your own)

1. Install Steam and log in. Keep it running.
2. Build: `cd desktop && npm install && npm run dist`, or download a build from the Actions tab.
3. Run the game from `desktop/dist/<os>-unpacked/`. With App ID 480, Steam shows you as playing "Spacewar". Shift+Tab opens the overlay.
4. Check: Options › Desktop says "Steam connected"; fullscreen and Restore a backup work; quitting and reopening keeps your progress.
5. Achievements only show once your real App ID has them (step 6 above). Unlocks earned before that are sent again on the next launch, so nothing is lost.
6. Once you have your App ID and depots, upload to the `beta` branch, install it from your Steam library (Properties › Betas), and test cloud saves between two computers.

## Launch checklist for 1.0

1. Set `GAME_VERSION` in `content.js` to `1.0.0` and the version in `desktop/package.json` to `1.0.0`. Any 1.x version starts everyone with a fresh save; beta saves are archived, not deleted.
2. Write the 1.0 entry at the top of `CHANGELOG` in `content.js`.
3. Put your real App ID in `desktop/steam_appid.txt` and `steam/app_build.vdf`.
4. Run the tests in `tests/`, then push a tag `v1.0.0` to build all three versions on GitHub.
5. Upload with `steam/upload.sh`, test the `beta` branch on Windows and a Steam Deck, then set the build live on the `default` branch.
6. In Steamworks: store page (copy in `steam/store_page.md`), screenshots, trailer (optional), pricing, release date, and the content survey.
7. Submit the store page and the build for review (a few working days). A new Steamworks account must wait 30 days after paying the app fee before its first release, and the "Coming Soon" page must be public for at least two weeks before launch.
8. Archive the free web version at launch:
   - Make the repo private (GitHub › Settings › General › Danger Zone › Change visibility). A public repo lets anyone download the full game and build it for free. On a free GitHub plan, making it private also switches GitHub Pages off, which takes the web version offline.
   - Keep developing in the private repo: the desktop builds on GitHub Actions still work (private repos get 2,000 free minutes a month, and macOS builds count 10 times).
   - Don't use GitHub's "Archive this repository" button on this repo. It makes the repo read-only, so you couldn't push updates or patches.
   - If you'd rather leave a frozen copy online, publish an old beta build from a separate repo. Keep in mind a free full copy can cost you sales.
