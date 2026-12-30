"""Offline cross-build for the two NEXUS hosts. See BUILD.md."""
import os,sys,shutil,subprocess,zipfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
os.chdir(root)
tools=Path(os.environ.get('NEXUS_TOOLS',root.parent/'build/tools')).resolve()
out=root/'out'
out.mkdir(exist_ok=True)
def run(*argv,cwd=root):
 print('>',*argv,flush=True)
 subprocess.run([str(x) for x in argv],cwd=cwd,check=True)
def blank(name):
 p=out/name
 if p.exists(): shutil.rmtree(p)
 p.mkdir()
 return p
def desktop():
 w=blank('win')
 sdk=Path(os.environ.get('WEBVIEW_SDK',tools/'webview'))
 lib=tools/'usr/lib/mono/4.5'
 mcs=['mcs']
 nsis='makensis'
 if lib.exists():
  os.environ.update(MONO_PATH=str(lib),MONO_CFG_DIR=str(tools/'etc'),NSISDIR=str(tools/'usr/share/nsis'))
  mcs=[tools/'usr/bin/mono',lib/'mcs.exe']
  nsis=tools/'usr/bin/makensis'
 refs=['System.Windows.Forms','System.Web.Extensions','System.Core','System.Drawing']
 for t in ['Core','WinForms']:
  f=sdk/'lib/net462'/('Microsoft.Web.WebView2.'+t+'.dll')
  refs.append(str(f))
  shutil.copy(f,w)
 shutil.copy(sdk/'runtimes/win-x64/native/WebView2Loader.dll',w)
 run(*mcs,'-nologo','-langversion:7.2','-platform:x64','-optimize+','-target:winexe','-win32icon:windows/nexus.ico','-out:'+str(w/'NEXUS.exe'),*['-r:'+r for r in refs],*sorted((root/'windows').glob('*.cs')))
 shutil.copytree(root/'app',w/'app')
 run(nsis,'-V2','setup.nsi',cwd=root/'windows')
def mobile():
 a=blank('android')
 sdk=Path(os.environ.get('ANDROID_HOME',tools))
 bt=Path(os.environ.get('ANDROID_BUILD_TOOLS',sdk/'build-tools/35.0.0'))
 if not bt.exists():bt=tools/'android-15'
 jar=sdk/'platforms/android-35/android.jar'
 if not jar.exists():jar=tools/'android-35/android.jar'
 for s in ('classes','dex'):(a/s).mkdir()
 run('java','-m','jdk.compiler/com.sun.tools.javac.Main','-encoding','UTF-8','-source','8','-target','8','-Xlint:-options','-bootclasspath',str(bt/'core-lambda-stubs.jar')+os.pathsep+str(jar),'-d',a/'classes',*sorted(Path('android/src').rglob('*.java')))
 with zipfile.ZipFile(a/'classes.jar','w',zipfile.ZIP_DEFLATED) as z:
  for f in sorted((a/'classes').rglob('*.class')):z.write(f,f.relative_to(a/'classes'))
 run(bt/'d8','--release','--min-api','26','--lib',jar,'--output',a/'dex',a/'classes.jar')
 run(bt/'aapt','package','-f','-M','android/AndroidManifest.xml','-S','android/res','-I',jar,'-A','app','-F',a/'base.apk')
 with zipfile.ZipFile(a/'base.apk','a',zipfile.ZIP_DEFLATED) as z:
  for f in (a/'dex').glob('*.dex'):z.write(f,f.name)
 run(bt/'zipalign','-f','-p','4',a/'base.apk',a/'aligned.apk')
 key=Path(os.environ.get('NEXUS_KEY',root.parent/'build/signing/nexus.p12')).resolve()
 pw=Path(os.environ.get('NEXUS_KEY_PASS_FILE',key.parent/'pass')).resolve()
 apk=out/'NEXUS-Android.apk'
 run(bt/'apksigner','sign','--ks',key,'--ks-key-alias','nexus','--ks-pass','file:'+str(pw),'--v4-signing-enabled','false','--out',apk,a/'aligned.apk')
 run(bt/'apksigner','verify','--verbose','--print-certs',apk)
 run(bt/'zipalign','-c','4',apk)
 with zipfile.ZipFile(apk) as z:
  for f in Path('app').rglob('*'):
   if f.is_file():assert z.read('assets/'+str(f.relative_to('app')))==f.read_bytes(),f
if __name__=='__main__':
 target=sys.argv[1] if len(sys.argv)>1 else 'all'
 if target not in ('windows','android','all'):sys.exit('Expected windows, android or all')
 if target!='android':desktop()
 if target!='windows':mobile()
