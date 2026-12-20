"""Run with Python Playwright, Pillow, Chromium and ffmpeg. All endpoints are local."""
from pathlib import Path

from urllib.parse import urlsplit
import os, json, re, tempfile, zipfile, subprocess, hashlib, time, io, sys, mimetypes, wave, traceback
from PIL import Image
root=Path(__file__).resolve().parents[1]
origin='https://beyondthedates.github.io'
base=origin+'/beyond-the-dates-staging/'
uid='11111111-1111-4111-a111-111111111111'
assets={}
for i in range(2):
 b=io.BytesIO()
 Image.new('RGB',(180,120),['gold','grey'][i]).save(b,'JPEG')
 assets[str(i)+'.jpg']=b.getvalue()
b=io.BytesIO()
with wave.open(b,'wb') as w:w.setparams((1,2,8000,0,'NONE','NONE'));w.writeframes(bytes(16000))
assets['3.wav']=b.getvalue()
b=io.BytesIO()
with wave.open(b,'wb') as w:w.setparams((1,2,8000,0,'NONE','NONE'));w.writeframes(bytes(16000*61))
assets['long.wav']=b.getvalue()
with tempfile.TemporaryDirectory() as td:
 clip=str(Path(td)/'fixture.webm')
 subprocess.check_call(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=c=gold:s=180x120:r=10:d=1','-an','-vcodec','libvpx','-f','webm',clip])
 assets['clip.webm']=Path(clip).read_bytes()
assets['2.mp4']=subprocess.check_output(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=c=gold:s=180x120:r=10:d=1','-an','-vcodec','libx264','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'])
# Representative files for the offline transfer test. No proprietary sample required.
for mode in ['compressed','stored','unsafe']:
 b=io.BytesIO()
 with zipfile.ZipFile(b,'w',zipfile.ZIP_STORED if mode=='stored' else zipfile.ZIP_DEFLATED) as z:
  z.writestr('memorial.json',json.dumps(dict(memorial=dict(full_name='Avery Example',birth_date='1940-02-01',death_date='2021-05-10',obituary='Transferred story.'),memories=[dict(author='Friend',message='A favorite summer.')],photos=[dict(filename='portrait.jpg',caption='On the farm'),dict(filename='missing.jpg')])))
  z.writestr('Gallery/portrait.jpg',assets['0.jpg'])
  z.writestr('Gallery/copy.jpg',assets['0.jpg'])
  if mode=='unsafe':z.writestr('../ignored.txt','Invalid entry')
 assets[mode+'.zip']=b.getvalue()
# Single-page text PDF. The parser should not need to render or fetch external assets.
content=b'BT /F1 12 Tf 40 710 Td (Name: Test Harper) Tj 0 -18 Td (Obituary: A sample story.) Tj ET'
objects=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
 b'<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >>',
 b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',b'<< /Length %d >>\nstream\n'%len(content)+content+b'\nendstream']
pdf=b'%PDF-1.4\n'
xref=b'xref\n0 6\n0000000000 65535 f \n'
for n,obj in enumerate(objects,1):
 xref+=b'%010d 00000 n \n'%len(pdf)
 pdf+=b'%d 0 obj\n'%n+obj+b'\nendobj\n'
assets['sample.pdf']=pdf+xref+b'trailer << /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF'%len(pdf)
stub=json.loads(re.search(r'const stubText=(.*);',(root/'tests/v83-management-dom.cjs').read_text())[1])
fixture='window.fileSizes='+json.dumps([len(assets[k]) for k in sorted(assets)[:4]])+';(()=>{'+stub.split('let signed=')[0]+'})();'+(root/'tests/staging-fixtures.js').read_text()
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import parse_qs
import threading
issued=[]
class Local(BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def sendbytes(self,t,data):
  self.send_response(200);self.send_header('Content-Type',t);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store')
  self.send_header('Content-Security-Policy',"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'")
  self.end_headers();self.wfile.write(data)
 def do_GET(self):
  u=urlsplit(self.path);p=u.path;name=p.split('/')[-1] or 'index.html'
  if p=='/favicon.ico':return self.sendbytes('image/x-icon',b'')
  if p=='/':return self.sendbytes('text/html',b'<title>Staging regression tests</title><h1>Staging regression tests</h1><div id="progress">Running locally...</div><iframe id="test"></iframe><script src="/engine.js"></script>')
  if p=='/engine.js':return self.sendbytes('application/javascript;charset=utf-8',(root/'tests/engine.js').read_text().replace('/* transfer tests */',(root/'tests/transfer-cases.js').read_text()).replace('/* quick start tests */',(root/'tests/quick-start-cases.js').read_text()).replace('/* preview tests */',(root/'tests/preview-cases.js').read_text()).encode())
  if p.startswith('/site/vendor/pdfjs/') and name in ('pdf.min.mjs','pdf.worker.min.mjs'):
   return self.sendbytes('application/javascript',(root/'vendor/pdfjs'/name).read_bytes())
  if p.startswith('/fixtures/') and name in assets:return self.sendbytes(mimetypes.guess_type(name)[0],assets[name])
  if name.endswith('.png') or name in ('transfer-v119.js','transfer-ui-v119.js','transfer-reader.js','transfer-save.js','memorial-transfer.css','memorial-transfer.js','in-action.css','in-action.js','in-action.webp','free-preview.css','free-preview.js','memorial-landscape.jpg','family-help.css','family-help.js','family-mark.webp','quick-start.css','quick-start.js','operations-qr-encoder.js','renewal-assistant.js','renewal-preview.js','renewal-phone.js','legacy-links.js','legacy-shop.js','legacy-expansion.css') or name.endswith('.webmanifest'):
   if (root/name).is_file():return self.sendbytes('application/javascript;charset=utf-8' if name.endswith('.js') else mimetypes.guess_type(name)[0],(root/name).read_bytes())
  if p.startswith('/site/') and name.endswith('.html') and (root/name).is_file():
   data=(root/name).read_text()
   q=parse_qs(u.query)
   role=q.get('fixture',['out'])[0]
   portal=q.get('portal',['memorial_available'])[0]
   patch="window.addEventListener('error',e=>fetch('/error',{method:'POST',body:e.message+' '+e.lineno}));window.addEventListener('unhandledrejection',e=>fetch('/error',{method:'POST',body:String(e.reason)}));"
   patch+='window.asStaff='+json.dumps(role in ('in','denied'))+';window.denyTest='+json.dumps(role=='denied')+';window.portal='+json.dumps(portal if portal in ['activation_required','private','suspended'] else 'memorial_available')+';'
   if role!='missing':patch+=fixture
   data=re.sub(r'<script src="https://cdn.jsdelivr.net/[^"]+"></script>',lambda m:'<script>'+patch+'</script>',data)
   data=data.replace('https://beyondthedates.life/logo.jpg','/fixtures/0.jpg').replace('https://onamwjlwahkppkdjfxtt.supabase.co',address)
   return self.sendbytes('text/html;charset=utf-8',data.encode())
  print('404',self.path[:130],flush=True);self.send_error(404)
 def do_POST(self):
  data=self.rfile.read(min(int(self.headers.get('Content-Length',0)),4000000))
  if self.path=='/functions/v1/public-memorial-activity':return self.sendbytes('application/json',b'{"message":"Awaiting review"}')
  if self.path=='/functions/v1/public-memorial-media':
   mid=json.loads(data).get('media_id');k=sorted(assets)[int(mid[-1]) if mid else 0]
   return self.sendbytes('application/json',json.dumps({'url':address+'/fixtures/'+k,'expires_in':300}).encode())
  if self.path=='/results':
   j=json.loads(data);issued.append(j)
   print(j['size'],len(j['results']),j['errors'],flush=True)
   print('Transfer checks',sum('transfer' in path.lower() for path,label in j['results']),flush=True)
  elif self.path=='/error':
   print('browser error',data[:150],flush=True);errors.append(str(data[:150]))
  elif self.path=='/archive':
   try:
    with zipfile.ZipFile(io.BytesIO(data)) as z,tempfile.TemporaryDirectory() as td:
     assert z.testzip() is None
     assert all((Path(td)/n).resolve().is_relative_to(Path(td)) for n in z.namelist())
     z.extractall(td)
     j=json.loads((Path(td)/'Memorial.json').read_text())
     assert j['memorial']['full_name']=='Avery Example' and len(j['archive_media'])==4 and 'Avery Example' in (Path(td)/'Memorial.txt').read_text()
     for row in j['archive_media']:
      assert (Path(td)/row['archive_name']).read_bytes()==assets[row['object_path'].split('/')[-1]]
     print('ZIP restore verified',flush=True)
   except Exception as e:print('archive failed',e);self.send_error(400);return
  elif self.path=='/qr':(out/'training.png').write_bytes(data)
  self.sendbytes('text/plain',b'ok')
errors=[]
out=Path(tempfile.mkdtemp(prefix='btd-test-'))
print(out,flush=True)
srv=ThreadingHTTPServer(('127.0.0.1',0),Local)
address='http://127.0.0.1:'+str(srv.server_port)
threading.Thread(target=srv.serve_forever,daemon=True).start()
if '--gtk' in sys.argv:
 from webkit_runner import start
 start(address)
else:
 from playwright.sync_api import sync_playwright
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('BTD_CHROMIUM'))
  page=browser.new_page()
  page.on('pageerror',lambda e: print('UI exception',str(e)[:160],flush=True))
  page.goto(address)
  deadline=time.monotonic()+220
  while time.monotonic()<deadline and page.title()!='suite finished':
   if page.title().startswith('ERROR'):raise RuntimeError(page.title())
   time.sleep(.2)
  assert page.title()=='suite finished',page.title()
  browser.close()
srv.shutdown()
(out/'results.json').write_text(json.dumps(issued,indent=2))
if len(issued)!=4 or any(r['errors'] for r in issued) or errors:sys.exit(1)
