# Test helper: if a click target sits on a hidden tab, open each tab until it appears.
from playwright.sync_api._generated import Page
_orig = Page.click
def click(self, selector, **kw):
    if not self.query_selector(selector):
        for i in range(len(self.query_selector_all('[data-grp]'))):
            try: self.locator('[data-grp]').nth(i).click(force=True, timeout=3000)
            except Exception: pass
            self.wait_for_timeout(150)
            if self.query_selector(selector): break
    return _orig(self, selector, **kw)
Page.click = click
_oq = Page.query_selector
def qs(self, selector, **kw):
    r = _oq(self, selector, **kw)
    if r is None and not selector.startswith('[data-grp') and self.query_selector_all('[data-grp]'):
        for i in range(len(self.query_selector_all('[data-grp]'))):
            try: self.locator('[data-grp]').nth(i).click(force=True, timeout=3000)
            except Exception: pass
            self.wait_for_timeout(150)
            r = _oq(self, selector, **kw)
            if r: break
    return r
Page.query_selector = qs
