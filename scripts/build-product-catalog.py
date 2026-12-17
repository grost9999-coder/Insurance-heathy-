"""Build bundled lookup data; does not infer insurance benefits from product names."""
import sys,json,hashlib,collections
from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as ET
import posixpath
from openpyxl import load_workbook
source_path=Path(sys.argv[1])
# Read values lazily. Loading tens of thousands of native hyperlinks into
# openpyxl's mutable worksheet is costly, so retain their XML targets separately.
NS={'s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main','r':'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
hyperlinks={}
with ZipFile(source_path) as archive:
 workbook=ET.parse(archive.open('xl/workbook.xml')).getroot()
 sheet=next(s for s in workbook.find('s:sheets',NS) if s.attrib['name']=='全商品清單')
 rid=sheet.attrib['{'+NS['r']+'}id']
 rel=next(r for r in ET.parse(archive.open('xl/_rels/workbook.xml.rels')).getroot() if r.attrib['Id']==rid)
 target=rel.attrib['Target']
 sheet_path=target.lstrip('/') if target.startswith('/') else posixpath.normpath(posixpath.join('xl',target))
 rel_path=posixpath.join(posixpath.dirname(sheet_path),'_rels',posixpath.basename(sheet_path)+'.rels')
 targets={}
 if rel_path in archive.namelist():
  targets={r.attrib['Id']:r.attrib.get('Target','') for r in ET.parse(archive.open(rel_path)).getroot() if r.attrib.get('TargetMode')=='External'}
 for event,node in ET.iterparse(archive.open(sheet_path),events=('end',)):
  if node.tag=='{'+NS['s']+'}hyperlink':
   address=node.attrib.get('ref',''); url=targets.get(node.attrib.get('{'+NS['r']+'}id'),node.attrib.get('location',''))
   if url:hyperlinks[address]=url
  node.clear()
w=load_workbook(source_path,read_only=True,data_only=True); groups={}; count=0
for row_number,row in enumerate(w['全商品清單'].iter_rows(min_row=2),start=2):
 v=[c.value for c in row]
 if not v[5]:continue
 count+=1
 def link(i):
  s=str(hyperlinks.get(('M' if i==12 else 'N')+str(row_number),v[i] or ''))
  return s if s.startswith(('https://','http://')) else ''
 a=[str(v[i] or '').strip() for i in [2,5,6,3,4,7,8,9,10,11]]+[link(12),link(13),str(v[14] or ''),str(v[1] or ''),str(v[15] or '').strip()]
 # Only exact duplicate metadata collapses; differing versions/sources remain visible.
 key=json.dumps(a,ensure_ascii=False)
 if key not in groups:groups[key]=[a,[]]
 groups[key][1].append(row_number)
products=[]
for key,(a,rows) in groups.items():products.append([hashlib.sha256(key.encode()).hexdigest()[:20]]+a+[rows])
data={'schema':1,'source':source_path.name,'sourceSha256':hashlib.sha256(source_path.read_bytes()).hexdigest(),'sourceSheet':'全商品清單','sourceRows':count,'count':len(products),'duplicatesCollapsed':count-len(products),'companies':len(set(p[1] for p in products)),'fields':['id','company','name','code','category','type','currency','document','saleDate','endDate','status','termsUrl','detailUrl','source','business','notes','rows'],'products':products}
# Shard output (~0.8MB each) so no single file exceeds push limits.
import os,glob
for old in glob.glob('www/product-catalog-data-*.js')+['www/product-catalog-manifest.js','www/product-catalog-data.js']:
 if os.path.exists(old):os.remove(old)
shards=[];current=[];size=0
for prod in products:
 chunk=json.dumps(prod,ensure_ascii=False,separators=(',',':'))
 if current and size+len(chunk.encode())>800000:
  shards.append(current);current=[];size=0
 current.append(prod);size+=len(chunk.encode())+1
if current:shards.append(current)
manifest={k:v for k,v in data.items() if k!='products'};manifest['shards']=[]
for i,shard in enumerate(shards,1):
 name=f'product-catalog-data-{i:02d}.js'
 body='globalThis.PolicyProductCatalogShards=(globalThis.PolicyProductCatalogShards||[]);globalThis.PolicyProductCatalogShards.push('+json.dumps(shard,ensure_ascii=False,separators=(',',':'))+');\n'
 open('www/'+name,'w').write(body)
 manifest['shards'].append({'file':name,'count':len(shard),'bytes':len(body.encode())})
open('www/product-catalog-manifest.js','w').write('globalThis.PolicyProductCatalogManifest='+json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+';\n')
print({k:v for k,v in data.items() if k not in ('products','fields')})
