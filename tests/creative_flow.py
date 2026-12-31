"""Play the actual browser .g6project metadata/ref flow, with no mocked picker."""
from browser import *
from playwright.sync_api import expect

FIX=ROOT/'tests/creative-fixtures'
def count(p):
    return p.evaluate("NexusState.ws.items.filter(n=>!!n.creative).length")

def choose(p,name,action='importCreative'):
    with p.expect_file_chooser() as fc:
        press(p,action)
    fc.value.set_files(str(FIX/(name+'.g6project')))

def begin(p,name):
    if p.locator('#panel').is_visible():press(p,'close')
    press(p,'create')
    choose(p,name)

def play(b,url,mobile):
    p,errors=page(b,url,mobile)
    tag='phone' if mobile else 'desktop'
    try:
        begin(p,'embedded')
        expect(p.locator('#modal')).to_contain_text('Manifest structure and checksum checked')
        expect(p.locator('#modal')).to_contain_text('Document and media contents have not been verified')
        assert count(p)==0
        press(p,'cancel');assert count(p)==0
        begin(p,'duplicate-json-manifest')
        expect(p.locator('#toast')).to_contain_text('duplicate')
        assert count(p)==0
        begin(p,'embedded')
        expect(p.locator('#modal')).to_contain_text('Add a creative project reference')
        snap(p,'creative-'+tag+'-review')
        press(p,'confirmCreative')
        expect(p.locator('#panel')).to_contain_text('Locate package')
        assert count(p)==1
        expect(p.locator('#panel')).to_contain_text('not editable media')
        snap(p,'creative-'+tag+'-card')
        # A similarly identified package must not become a local grant.
        choose(p,'missing','locateCreative')
        expect(p.locator('#modal')).to_contain_text('Matching manifest')
        expect(p.locator('#modal')).to_contain_text('Use your file manager')
        press(p,'handoffCreative')
        assert count(p)==1
        choose(p,'collision','locateCreative')
        expect(p.locator('#toast')).to_contain_text('does not match')
        assert count(p)==1
        # Reload has no file access; card persists as metadata.
        title=p.locator('#panel h1').first.inner_text()
        p.reload();p.wait_for_selector('body.ready',state='attached')
        press(p,'search');p.fill('#find',title)
        p.locator('#results .item').filter(has_text=title).first.click()
        expect(p.locator('#panel')).to_contain_text('Locate package')
        assert count(p)==1
        begin(p,'missing')
        expect(p.locator('#modal')).to_contain_text('already indexed')
        press(p,'confirmCreative');expect(p.locator('#panel')).to_be_visible();assert count(p)==1
        begin(p,'revision')
        expect(p.locator('#modal')).to_contain_text('separate reference')
        press(p,'confirmCreative');expect(p.locator('#panel')).to_be_visible();assert count(p)==2
        begin(p,'collision')
        expect(p.locator('#modal')).to_contain_text('different manifest content')
        press(p,'confirmCreative');expect(p.locator('#panel')).to_be_visible();assert count(p)==3
        expect(p.locator('#panel')).to_contain_text('Revision identity collision')
        # Fresh storage profile imports just a NEXUS encrypted reference.
        assert p.evaluate("NexusState.ws.items.filter(n=>n.creative).every(n=>!('token' in n.creative)&&!('path' in n.creative))")
        assert not errors,errors
        print(tag,'metadata preview, cancel, invalid, import, locate, mismatch, reboot, dedupe, independent revision, collision passed')
    finally:
        p.context.close()

if __name__=='__main__':
    with launch(False) as (b,url):
        for mobile in (False,True): play(b,url,mobile)
