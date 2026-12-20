import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
GED=("\n".join(["0 HEAD","1 CHAR UTF-8","0 @I1@ INDI","1 NAME Example /Subject/","1 DEAT Y","0 @I2@ INDI","1 NAME Example /Parent/","1 DEAT Y","0 @I3@ INDI","1 NAME Private /Living/","0 @F1@ FAM","1 HUSB @I2@","1 CHIL @I1@","0 TRLR"])).encode()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('BTD_CHROMIUM','/usr/bin/chromium'),headless=True,args=["--no-sandbox"])
    for width in (390, 1024):
        page=browser.new_page(viewport={"width":width,"height":844})
        page.set_content('<main></main>')
        page.add_script_tag(path=str(ROOT/'transfer-v119.js'))
        page.add_script_tag(path=str(ROOT/'transfer-ui-v119.js'))
        page.evaluate("""() => {window.saved=[];window.opts={panel:document.querySelector('main'),memorial:{full_name:'Example Subject'},root:{id:'r'},people:[{full_name:'Example Subject'}],save:async p=>{window.saved.push(p);return {members_added:p.members.length,relationships_added:p.relationships.length}}}; BTDTransferUI119.openTree(opts);}""")
        page.get_by_label('Choose GEDCOM file').set_input_files({"name":"tree.ged","mimeType":"text/plain","buffer":GED})
        page.get_by_label('Choose memorial subject from the file').select_option('@I1@')
        expect(page.locator('[data-people]').get_by_text('Private Living',exact=True)).to_have_count(0)
        page.get_by_role('button',name='Select all available').click()
        expect(page.get_by_text('Review 1 relatives and 1 connections')).to_be_visible()
        expect(page.get_by_role('button',name='Import reviewed relatives')).to_be_disabled()
        page.get_by_label('I own or have permission').check()
        page.get_by_role('button',name='Import reviewed relatives').click()
        expect(page.locator('dialog')).to_have_count(0)
        assert page.evaluate('saved.length')==1
        assert page.evaluate('saved[0].relationships[0].b')==1
        # Failure locks further submits until closing/reloading instead of risking duplicate writes.
        page.evaluate("""() => {opts.save=async()=>{throw Error('Network error')}; BTDTransferUI119.openTree(opts);}""")
        page.get_by_label('Choose GEDCOM file').set_input_files({"name":"tree.ged","mimeType":"text/plain","buffer":GED})
        page.get_by_label('Choose memorial subject from the file').select_option('@I1@')
        page.get_by_role('button',name='Select all available').click()
        page.get_by_label('I own or have permission').check()
        page.get_by_role('button',name='Import reviewed relatives').click()
        expect(page.get_by_text('Import was not confirmed.',exact=False)).to_be_visible()
        expect(page.get_by_role('button',name='Import reviewed relatives')).to_be_disabled()
        page.get_by_role('button',name='Close',exact=True).click()
        page.evaluate("""() => {window.story=''; BTDTransferUI119.openStory({panel:opts.panel,memorial:opts.memorial,existing:'Existing story',apply:t=>window.story=t});}""")
        page.get_by_label('Choose plain text memorial story').set_input_files({"name":"obituary.txt","mimeType":"text/plain","buffer":b"Transferred story <script>literal</script>"})
        expect(page.get_by_label('Review memorial story text')).to_have_value('Transferred story <script>literal</script>')
        page.get_by_role('button',name='Add to story editor').click()
        expect(page.get_by_text('Confirm permission and privacy review first.')).to_be_visible()
        page.get_by_label('I have permission to transfer').check()
        page.get_by_role('button',name='Add to story editor').click()
        expect(page.locator('dialog')).to_have_count(0)
        assert page.evaluate('story')=='Existing story\n\nTransferred story <script>literal</script>'
        page.close()
    browser.close()
print('PASS V119 Chromium phone and tablet: import review, exclusions, consent, success, uncertain save, text transfer and literal markup')
