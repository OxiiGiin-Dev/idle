// Copies the web game (repo root) into desktop/game so the desktop build ships the same files.
// It also downloads the two Google Fonts the game uses and serves them locally, so the desktop
// game looks right with no internet connection. If the download fails, the build still works
// (the game falls back to the same fonts online, or to Georgia offline).
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..'), out = path.join(__dirname, '..', 'game');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'art.js', 'content.js', 'engine.js']) fs.copyFileSync(path.join(root, f), path.join(out, f));
// the text font (Atkinson Hyperlegible) and its licence ship in fonts/
fs.cpSync(path.join(root, 'fonts'), path.join(out, 'fonts'), { recursive: true });
console.log('Game files copied to', out);

// the stylesheet link is read from index.html, so a font change in the game is picked up here too
const FONT_CSS = ((fs.readFileSync(path.join(root, 'index.html'), 'utf8').match(/<link href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/) || [])[1] || '').replace(/&amp;/g, '&');
(async () => {
  try {
    if (!FONT_CSS) throw new Error('no Google Fonts link in index.html');
    const css = await (await fetch(FONT_CSS, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36' } })).text();
    const urls = [...new Set([...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]))];
    if (!urls.length) throw new Error('no font files in the stylesheet');
    fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
    let local = css;
    for (const [i, u] of urls.entries()) {
      const name = `f${i}.woff2`, buf = Buffer.from(await (await fetch(u)).arrayBuffer());
      fs.writeFileSync(path.join(out, 'fonts', name), buf); local = local.split(u).join(`fonts/${name}`);
    }
    fs.writeFileSync(path.join(out, 'fonts.css'), local);
    let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
    html = html.replace(/<link rel="preconnect"[^>]*>\s*/g, '').replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/, '<link href="fonts.css" rel="stylesheet">');
    fs.writeFileSync(path.join(out, 'index.html'), html);
    console.log(`Bundled ${urls.length} font files for offline play.`);
    // the font licenses travel with the fonts (SIL Open Font License 1.1)
    for (const [dir, name] of [['imfellenglishsc', 'IMFellEnglishSC']]) {
      try { const r = await fetch(`https://raw.githubusercontent.com/google/fonts/main/ofl/${dir}/OFL.txt`); if (r.ok) fs.writeFileSync(path.join(out, 'fonts', `OFL-${name}.txt`), await r.text()); }
      catch (e) { console.log('Font license not downloaded:', name, e.message); }
    }
  } catch (e) { console.log('Fonts not bundled (the game will use Google Fonts when online):', e.message); }
})();
