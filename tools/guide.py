"""Render the field guide with the synthetic captures made by tests/browser.py."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
out=root/'out'
out.mkdir(exist_ok=True)
screens=Path(os.environ.get('NEXUS_TEST_OUT',out/'tests')).resolve()
def sec(num,name,head,body,extra=''):
 return f'<section class="{extra}"><header><img src="../app/mark.svg"><b>N E X U S</b><span>{name}</span></header><h1>{head}</h1>{body}<footer>FIELD GUIDE &nbsp; / &nbsp; 1.1.0-rc1 <span>{num:02d} &nbsp; / &nbsp; 05</span></footer></section>'
def block(t,s):return f'<article><h2>{t}</h2><p>{s}</p></article>'
def cap(s):return f'<h3>{s}</h3>'
def box(s):return '<div class="box">'+s+'</div>'
def image(name,klass=''):return f'<img class="{klass}" src="{(screens/(name+".png")).as_uri()}">'
def grid(a,b):return '<div class="grid"><div>'+a+'</div><div>'+b+'</div></div>'
html="""<!doctype html><html lang="en"><meta charset="utf-8"><title>NEXUS • Field guide</title>
<style>
@font-face{font-family:Inter;src:url(../app/fonts/inter.woff2);font-weight:100 900}
@font-face{font-family:Serif;src:url(../app/fonts/serif.woff2)}
@font-face{font-family:Mono;src:url(../app/fonts/mono.woff2)}
@page{size:760px 1000px;margin:0}
*{box-sizing:border-box}html,body{margin:0;padding:0;font:16px/1.58 Inter,sans-serif;color:#16181d;-webkit-print-color-adjust:exact}
section{position:relative;height:1000px;width:760px;padding:45px 54px 70px;page-break-after:always}
section:last-child{page-break-after:auto}
header,footer{display:flex;align-items:center;font:12px Mono,monospace;letter-spacing:.08em;color:#575c66}
header{height:38px;gap:13px}header img{width:38px}header b{font:600 16px Inter;letter-spacing:.1em;color:#13151a}header span,footer span{margin-left:auto;text-transform:uppercase}
footer{position:absolute;left:54px;right:54px;bottom:33px;border-top:1px solid #d2d5dc;padding-top:13px}
h1{font:normal 61px/1.05 Serif,serif;letter-spacing:-.015em;margin:36px 0 26px}
h2{font:600 19px/1.25 Inter,sans-serif;margin:0 0 7px;letter-spacing:-.025em}
h3{font:13px/1.3 Mono,monospace;letter-spacing:.08em;text-transform:uppercase;color:#646975;margin:22px 0 15px}
p{margin:0;color:#474c57}article{margin-bottom:21px;break-inside:avoid}
img{width:100%;display:block;border-radius:15px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:29px}
.box{margin:18px 0;padding:16px 19px;border-radius:12px;background:#f1f2f5;color:#363b44;font-size:15px;line-height:1.5}
.dark{background:#090a0e;color:#fafbfc}.dark :is(header,footer,p,h3){color:#c4c7cf}.dark header b{color:white}.dark footer{border-color:#2b2f38}
.dark>img{border:1px solid #282b30;margin:26px 0}
.lead{font-size:19px;line-height:1.55;max-width:610px;letter-spacing:-.013em}
.split{display:grid;grid-template-columns:281px 1fr;gap:35px}
.split img{border:1px solid #15161a;border-radius:21px}
code{font:14px Mono,monospace;overflow-wrap:anywhere}
.small{font-size:14px}.split+.small{margin-top:20px}
</style><body>"""
html+=sec(1,'Personal edition','Your universe, close at hand.',
 '<p class="lead">A local map of notes, projects and files. Start with the 24 editable example stars, then build a space of your own.</p>'+
 image('desktop')+grid(block('Explore Atlas','Select the bright central star. Follow a connection, finish a task or add a project note.'),block('Start with a blank map','Choose the NEXUS name, enter a workspace name and select Create blank. Your sample map stays available.')),'dark')
html+=sec(2,'Installation','Before your first session',
 block('Windows 10 or 11 · x64','Check the installer against SHA256SUMS.txt. Open NEXUS-Setup-x64.exe, then launch NEXUS from Start. The unsigned installer runs for your account. A current Microsoft Edge WebView2 Runtime and .NET Framework 4.8 are required. The installer does not download them.')+
 block('Android · API 26 or later','Use an up-to-date Android System WebView. Check NEXUS-Android.apk against the supplied hash, then open it with the system package installer. This is a privately signed build. Device policy may restrict sideloading. Keep security protections enabled.')+
 block('Check with sample data first','Open Atlas, edit a note, close the app and reopen it. Confirm that the change survived. Try a small test folder before connecting a large collection. Export an encrypted copy and verify you can import it on a second profile before relying on the workspace.')+
 box('The release packages were built and inspected in a Linux cloud environment. Windows installation and first launch remain unverified. Android installed in an emulator, where system services stalled and WebView crashed. A clean device launch and physical cross-device sync remain unverified.')+
 cap('Storage and removal')+
 '<p>Windows keeps your profile in <code>%LOCALAPPDATA%\\NEXUSAtlas</code> after uninstall. Clearing Android app data or uninstalling removes its private workspace. Export first. A build signed with a new key cannot install over an existing Android build signed with another key.</p>')
html+=sec(3,'Map and editing','Move between ideas',
 '<div class="split">'+image('mobile-atlas')+'<div>'+
 block('Navigate the map','Drag empty sky to pan. Use the wheel or pinch to zoom. Tap a group to move closer. Use the fit icon to recover the map. Save a camera position under Bookmarks.')+
 block('Place a new star','Double-click or double-tap empty sky. Choose a note, task, project or idea. Drag a star to rearrange it. On touch, hold for a third of a second before moving.')+
 block('Build connections','Use Link star for a manual link. Shared tags and <code>[[Title]]</code> references add automatic links. Assign a project in the editor to group your work.')+
 block('Track progress','Open a project to add tasks or notes. Select a task to set a date or change its status. A checkmark updates the project progress bar.')+'</div></div>'+
 '<p class="small">The example project above is shown in the touch layout. Open Settings to archive the sample stars or reduce motion.</p>')
html+=sec(4,'Files and discovery','Find the thread',
 block('Connect a source','Choose Create star and Link folder, Link file or Link application. NEXUS uses the system picker. Windows lets you choose an executable. Android lists launcher apps. Only link applications you trust. Use Settings → Local sources to refresh or disconnect.')+
 block('Know what gets indexed','Scans stop at 6,000 items per folder on Windows and 4,000 on Android. Hidden entries are skipped. Pick smaller subfolders if you hit a limit. The app watches for changes while open. Provider delays can require a manual refresh. Text excerpts are optional and off by default.')+
 block('Read and edit','Previews are limited to 8 MB. Text, Markdown, images, PDF pages and supported media open inline. Copy text into a note for editing. Markdown exports make a separate file. Linked originals remain unchanged. Notes save automatically, with a local save indicator.')+
 block('Ask NEXUS','The bundled MiniLM model finds related passages in English. The first request loads the model on your device. Results are extracts from your workspace. It ranks up to 96 candidates on Windows and 50 on Android. Search remains available independently.')+
 cap('Keyboard essentials')+grid(block('Ctrl K · Search','Try <code>type:task is:doing</code>, <code>#travel</code> or <code>is:pinned</code>. Use arrow keys and Enter.'),block('Ctrl P · Commands','Use Ctrl N for a note and Ctrl S to save in the editor. Esc closes a layer. Press 0 to fit the map.')))
html+=sec(5,'Sync and recovery','Sync across devices',
 block('01   Export an encrypted copy','Choose the lock icon and Export encrypted copy. Use a strong passphrase of at least 12 characters. Store it safely. The app cannot reset it. Keep a separate backup before starting a transfer.')+
 block('02   Move one file','Copy the .nexus file to a second device or a shared storage provider you trust. On the second device, choose Import or merge, enter the passphrase and review the changes. The encrypted file limit is 24 MB.')+
 block('03   Sync one device at a time','Use Sync with file to select the latest copy. Review the counts and approve the merge. Wait for your provider to finish copying before you repeat on another device. Diverging edits create conflict copies. In case of trouble, use Save recovery copy to retrieve the previous encrypted file.')+
 box('Personal stars, archived entries, links between personal stars, positions and bookmarks travel with the workspace. Files, permissions, launcher shortcuts, activity history and device settings stay local. Reconnect sources on each device.')+
 block('Keep your working copy private','The transfer file uses AES-256-GCM. Local data uses the device profile and its access controls. Protect the device and use independent backups. NEXUS has no hosted sync server. File providers operate under their own privacy policies.')+
 '<p class="small">See README.md, BUILD.md and docs/VERIFICATION.md in the source archive for operating limits, build instructions and the test record.</p>')
html+='</body></html>'
path=out/'guide.html';path.write_text(html)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('NEXUS_CHROME'),headless=True)
 p=b.new_page()
 p.goto(path.as_uri());p.evaluate('document.fonts.ready')
 assert p.evaluate('Array.from(document.images).every(i=>i.naturalWidth>0)')
 gaps=p.evaluate('Array.from(document.querySelectorAll("section"),s=>s.querySelector("footer").getBoundingClientRect().top-s.querySelector("footer").previousElementSibling.getBoundingClientRect().bottom)')
 print('Bottom clearance before footer:',gaps)
 if min(gaps)<9:
  p.add_style_tag(content='section{font-size:15px} article{margin-bottom:17px} h1{font-size:56px;margin:30px 0 24px} .box{font-size:14px}')
  gaps=p.evaluate('Array.from(document.querySelectorAll("section"),s=>s.querySelector("footer").getBoundingClientRect().top-s.querySelector("footer").previousElementSibling.getBoundingClientRect().bottom)')
  print('Adjusted clearance',gaps)
 assert min(gaps)>5
 p.pdf(path=out/'NEXUS-Guide.pdf',prefer_css_page_size=True,print_background=True,tagged=True)
 b.close()
