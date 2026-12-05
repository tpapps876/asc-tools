"""Inline data/ and the shared loader into a built page (rule 8: every tool reads the same data)."""
import glob, json, os

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..'))


def asc_data_js():
    data = {}
    base = os.path.join(ROOT, 'data')
    for f in sorted(glob.glob(os.path.join(base, '**', '*.json'), recursive=True)):
        key = os.path.relpath(f, base).replace(os.sep, '/')[:-5]
        with open(f, encoding='utf-8') as fh:
            data[key] = json.load(fh)
    loader = ''
    for f in ('data.js', 'model.js'):            # data loader, then the typed project model
        with open(os.path.join(ROOT, 'shared', f), encoding='utf-8') as fh:
            loader += fh.read() + '\n'
    return 'globalThis.ASC_DATA=' + json.dumps(data, separators=(',', ':'), sort_keys=True) + ';\n' + loader
