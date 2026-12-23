"""Merge the life-insurance workbook into the bundled catalog without replacing it.

Existing product metadata is retained. Shared registry IDs get source references;
only previously absent registry IDs create products. No benefit amounts inferred.
Run from the repository root: python scripts/merge-life-catalog.py SOURCE.xlsx
"""
import hashlib
import json
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from openpyxl import load_workbook


def registry_id(url):
    return parse_qs(urlsplit(str(url or '')).query).get('productId', [''])[0]


def merge(source_path, output=Path('www')):
    source_path = Path(source_path)
    manifest_path = output / 'product-catalog-manifest.js'
    manifest = json.loads(manifest_path.read_text().split('=', 1)[1].strip().rstrip(';'))
    source_hash = hashlib.sha256(source_path.read_bytes()).hexdigest()
    source_id = 'life-' + source_hash[:16]
    if any(s['id'] == source_id for s in manifest.get('supplementalSources', [])):
        return {'alreadyIntegrated': True, 'sourceId': source_id}
    fields = manifest['fields']
    products = []
    for shard in manifest['shards']:
        body = (output / shard['file']).read_text()
        products.extend(json.loads(body.split('.push(', 1)[1].rsplit(');', 1)[0]))
    known = {registry_id(p[fields.index('detailUrl')]) for p in products}
    workbook = load_workbook(source_path, read_only=True, data_only=True)
    sheet = workbook['壽險商品清單']
    records = {}; rows = 0
    for row_number, values in enumerate(sheet.iter_rows(min_row=2, values_only=True), 2):
        if len(values) < 8 or not values[3]:
            continue
        company, category, kind, name, sale, end, code, url = [str(v or '').strip() for v in values[:8]]
        if not re.fullmatch(r'[A-Za-z0-9-]+', code) or registry_id(url) != code or not url.startswith('https://insprod.tii.org.tw/'):
            raise ValueError(f'Invalid registry reference at row {row_number}; not silently skipped')
        rows += 1
        record = records.setdefault(code, {'sourceId': source_id, 'registryId': code, 'company': company, 'name': name,
            'type': kind, 'saleDate': sale, 'endDate': end, 'detailUrl': url, 'categories': [], 'rows': [], 'variants': []})
        record['rows'].append(row_number)
        if category not in record['categories']:
            record['categories'].append(category)
        variant = [company, kind, name, sale, end]
        if variant != [record[k] for k in ['company', 'type', 'name', 'saleDate', 'endDate']] and variant not in record['variants']:
            record['variants'].append(variant)
    workbook.close()
    additions = []
    for code, record in records.items():
        if code in known:
            continue
        values = {'id': hashlib.sha256((source_id + ':' + code).encode()).hexdigest()[:20],
            'company': record['company'], 'name': record['name'], 'code': '', 'category': '／'.join(record['categories']),
            'type': record['type'], 'saleDate': record['saleDate'], 'endDate': record['endDate'],
            'detailUrl': record['detailUrl'], 'source': source_path.name, 'business': '壽險',
            'notes': '商品編號為保發中心登錄編號；不等於保單上的險種代號。給付表未核對。', 'rows': record['rows']}
        additions.append([values.get(k, '') for k in fields])
    if additions:
        name = f'product-catalog-data-{len(manifest["shards"])+1:02d}.js'
        body = 'globalThis.PolicyProductCatalogShards=(globalThis.PolicyProductCatalogShards||[]);globalThis.PolicyProductCatalogShards.push(' + json.dumps(additions, ensure_ascii=False, separators=(',', ':')) + ');\n'
        (output / name).write_text(body)
        manifest['shards'].append({'file': name, 'count': len(additions), 'bytes': len(body.encode())})
    refs = []; batch = {}; size = 0
    def save_refs():
        name = f'product-catalog-refs-{source_id}-{len(refs)+1:02d}.js'
        body = 'globalThis.PolicyProductCatalogReferences=Object.assign(globalThis.PolicyProductCatalogReferences||{},' + json.dumps(batch, ensure_ascii=False, separators=(',', ':')) + ');\n'
        (output / name).write_text(body)
        refs.append({'file': name, 'count': len(batch)})
    for code, record in records.items():
        entry_size = len(json.dumps(record, ensure_ascii=False).encode())
        if batch and size + entry_size > 700000:
            save_refs(); batch = {}; size = 0
        # Namespace references by source, retaining conflicting future imports.
        batch[source_id + ':' + code] = record; size += entry_size
    if batch:
        save_refs()
    manifest.setdefault('referenceShards', []).extend(refs)
    report = {'id': source_id, 'file': source_path.name, 'sha256': source_hash, 'sheet': sheet.title,
        'rows': rows, 'registryCount': len(records), 'matchedExisting': len(records.keys() & known),
        'addedProducts': len(additions), 'crossCategoryRows': rows - len(records)}
    manifest.setdefault('supplementalSources', []).append(report)
    manifest['count'] = len(products) + len(additions)
    manifest['companies'] = len({p[fields.index('company')] for p in products + additions})
    manifest_path.write_text('globalThis.PolicyProductCatalogManifest=' + json.dumps(manifest, ensure_ascii=False, separators=(',', ':')) + ';\n')
    return report


if __name__ == '__main__':
    print(json.dumps(merge(Path(sys.argv[1])), ensure_ascii=False))
