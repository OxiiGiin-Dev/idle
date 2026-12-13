from playwright.sync_api import sync_playwright
from PIL import Image, ImageEnhance, ImageOps
import io, os
out='/home/claude/idle/steam/achievement_icons'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':2200,'height':1000})
    pg.goto('file:///tmp/ach.html'); pg.wait_for_timeout(300)
    ids=pg.evaluate("[...document.querySelectorAll('.t')].map(e=>e.id)")
    for i in ids:
        im=Image.open(io.BytesIO(pg.locator('#'+i).screenshot())).convert('RGB').resize((64,64),Image.LANCZOS)
        im.save(f'{out}/{i}.png')
        g=ImageEnhance.Brightness(ImageOps.grayscale(im).convert('RGB')).enhance(.55)
        g.save(f'{out}/{i}_locked.png')
    print(len(ids))
