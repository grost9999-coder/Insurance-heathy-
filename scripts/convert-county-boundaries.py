"""Convert official NLSC EPSG:3824 GML to the app's local county reference.
Usage: PYTHONPATH=/tmp/policy-geo-tools python scripts/convert-county-boundaries.py archive.zip
Conversion dependency: shapely==2.1.2. No user coordinates or records are processed.
"""
import hashlib,json,sys,zipfile,xml.etree.ElementTree as ET
from pathlib import Path
from shapely.geometry import Polygon,MultiPolygon,mapping
source=Path(sys.argv[1]);archive=zipfile.ZipFile(source)
xml=archive.read('COUNTY_MOI_1140318.gml')
root=ET.fromstring(xml)
ns={'g':'http://www.opengis.net/gml','p':'http://standards.moi.gov.tw/schema/pub'}
def ring(node):
    return [[float(x) for x in pair.split(',')[:2]] for pair in node.text.split()]
features=[]
for member in root.findall('g:featureMember',ns):
    feature=member[0];name=feature.findtext('p:名稱',namespaces=ns)
    polygons=[]
    for polygon in feature.findall('.//g:Polygon',ns):
        outer=ring(polygon.find('g:outerBoundaryIs/g:LinearRing/g:coordinates',ns))
        holes=[ring(n)for n in polygon.findall('g:innerBoundaryIs/g:LinearRing/g:coordinates',ns)]
        polygons.append(Polygon(outer,holes))
    geometry=MultiPolygon(polygons).simplify(0.00005,preserve_topology=True)
    if not geometry.is_valid or geometry.is_empty:raise ValueError('Invalid geometry: '+name)
    features.append({'type':'Feature','properties':{'COUNTYNAME':name},'geometry':mapping(geometry)})
if len(features)!=22 or len({f['properties']['COUNTYNAME'] for f in features})!=22:raise ValueError('Expected 22 counties')
data={'type':'FeatureCollection','features':features}
# Preserve sufficient coordinate precision for the simplified geometries.
def rounded(o):
    if isinstance(o,float):return round(o,7)
    if isinstance(o,dict):return {k:rounded(v)for k,v in o.items()}
    if isinstance(o,(list,tuple)):return [rounded(v)for v in o]
    return o
out=Path('www/county-boundaries.geojson');out.write_text(json.dumps(rounded(data),ensure_ascii=False,separators=(',',':'))+'\n')
meta={'source':'內政部國土測繪中心','dataset':'https://data.gov.tw/dataset/7442','version':'COUNTY_MOI_1140318','crs':'EPSG:3824 (TWD97 longitude,latitude)','license':'政府資料開放授權條款－第1版','download':'https://www.tgos.tw/tgos/VirtualDir/Product/85bc9c19-a076-4d83-8955-eeecf2ebdae8/COUNTY_MOI_1140318_.zip','sourceZipSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'geojsonSha256':hashlib.sha256(out.read_bytes()).hexdigest(),'conversion':'Shapely 2.1.2 topology-preserving simplify tolerance 0.00005 degrees; 7 decimal places','use':'縣市建議填入，需本人核對；非測量、法律界址或精確地址判定。'}
Path('www/county-boundaries-source.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n');print('Converted',len(features),'counties, bytes:',out.stat().st_size)
