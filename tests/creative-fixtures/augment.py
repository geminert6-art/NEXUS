"""Regenerate the three NEXUS-specific fixtures from the independent embedded fixture."""
from pathlib import Path
import json,zipfile
root=Path(__file__).resolve().parent
with zipfile.ZipFile(root/'embedded.g6project') as f: entries={n:f.read(n) for n in f.namelist()}
for name,changes,force in [('forced-zip64',{},True),('collision',{'title':'Alternate conflict'},False),('revision',{'revisionId':'fcb57c2e-f7ad-471c-8a78-a1524af47dcd'},False)]:
 manifest=json.loads(entries['project.json'])
 if name=='revision':changes['parents']=[manifest['revisionId']]
 if changes:manifest.update(changes)
 with zipfile.ZipFile(root/(name+'.g6project'),'w',compression=zipfile.ZIP_STORED) as z:
  for n,b in entries.items():
   if changes and n=='project.json':b=json.dumps(manifest,separators=(',',':'),sort_keys=True,ensure_ascii=False).encode()
   info=zipfile.ZipInfo(n);info.create_system=3;info.external_attr=0o100644<<16
   with z.open(info,'w',force_zip64=force) as out:out.write(b)
