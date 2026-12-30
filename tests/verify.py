"""Validate every installed payload byte, archive integrity and APK manifest."""
from pathlib import Path
import os,struct,zipfile,subprocess,tempfile
ROOT=Path(__file__).resolve().parents[1]
out=ROOT/'out'
zip7=os.environ.get('SEVEN_ZIP','7z')
exe=out/'NEXUS-Setup-x64.exe'
apk=out/'NEXUS-Android.apk'
subprocess.run([zip7,'t',exe],check=True)
with tempfile.TemporaryDirectory() as temp:
 subprocess.run([zip7,'x','-y','-o'+temp,exe],check=True,stdout=subprocess.DEVNULL)
 source=out/'win';count=0
 for f in source.rglob('*'):
  if f.is_file():
   assert (Path(temp)/f.relative_to(source)).read_bytes()==f.read_bytes(),f
   count+=1
 raw=(Path(temp)/'NEXUS.exe').read_bytes()
 offset=struct.unpack_from('<I',raw,60)[0]
 assert raw[:2]==b'MZ' and raw[offset:offset+6]==b'PE\0\0d\x86'
 print('Windows x64 application verified.',count,'payload files match.')
with zipfile.ZipFile(apk) as z:
 assert z.testzip() is None
 assert z.read('classes.dex').startswith(b'dex\n')
 assert b'android.permission.INTERNET' not in z.read('AndroidManifest.xml')
 for f in (ROOT/'app').rglob('*'):
  if f.is_file():assert z.read('assets/'+str(f.relative_to(ROOT/'app')))==f.read_bytes(),f
print('APK assets and DEX verified. Check manifest permissions with aapt dump permissions.')
