"""Build bundled lookup data; does not infer insurance benefits from product names."""
import sys,json,hashlib,collections
from openpyxl import load_workbook
w=load_workbook(sys.argv[1],data_only=True); groups={}; count=0
for row in w['全商品清單'].iter_rows(min_row=2):
 v=[c.value for c in row]
 if not v[5]:continue
 count+=1
 def link(i):
  s=str(row[i].hyperlink.target if row[i].hyperlink else v[i] or '')
  return s if s.startswith(('https://','http://')) else ''
 a=[str(v[i] or '').strip() for i in [2,5,6,3,4,7,8,9,10,11]]+[link(12),link(13),str(v[14] or ''),str(v[1] or '')]
 # Only exact duplicate metadata collapses; differing versions/sources remain visible.
 key=json.dumps(a,ensure_ascii=False)
 if key not in groups:groups[key]=[a,[]]
 groups[key][1].append(row[0].row)
products=[]
for key,(a,rows) in groups.items():products.append([hashlib.sha256(key.encode()).hexdigest()[:20]]+a+[rows])
data={'schema':1,'source':'台灣30年保險商品整理_全商品版.xlsx','sourceRows':count,'count':len(products),'duplicatesCollapsed':count-len(products),'companies':len(set(p[1] for p in products)),'fields':['id','company','name','code','category','type','currency','document','saleDate','endDate','status','termsUrl','detailUrl','source','business','rows'],'products':products}
open('www/product-catalog-data.js','w').write('globalThis.PolicyProductCatalogData='+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n')
print({k:v for k,v in data.items() if k not in ('products','fields')})
