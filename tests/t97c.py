exec(open('/tmp/t97b.py').read().split("with sync_playwright() as p:")[0])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st):
        pg=b.new_page(viewport={'width':1300,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(800); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    for auto in (True, False):
        st=seed(bank={'wind_rune':50,'tide_rune':10,'brookfin':100},loc='ironpeak',seen={'farms':1,'ironpeak':1},opt={'autoTele':auto},view='combat',equip={'weapon':{'id':'steel_sword','q':1}})
        pg=page(st)
        pg.evaluate("[...document.querySelectorAll('.gtabs button,[data-grp]')].find(b=>/Greywood/.test(b.textContent))?.click()"); pg.wait_for_timeout(200)
        pg.click('[data-mon=goblin]'); pg.wait_for_timeout(300)
        print('auto' if auto else 'walk', num(pg,"return [S.loc, S.act&&S.act.a, S.trav&&S.trav.to, S.bank.wind_rune]"), pg.inner_text('#log').split('\n')[-2:])
        pg.close()
print(errs)
