"""Build ASC-Truss.html: python3 build.py [out.html]  (default ../../ASC-Truss.html)"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'shared'))
from build_data import asc_data_js
os.chdir(os.path.dirname(os.path.abspath(__file__)))
S = 'src'
def r(p): return open(p, encoding='utf-8').read()
def safe(js): return js.replace('</script', '<\\/script')
html = r(f'{S}/index.html')
libs = [r('node_modules/exceljs/dist/exceljs.min.js')]
app = [asc_data_js()] + [r(f'{S}/{f}') for f in ['sections.js', 'engine.js', 'members.js', 'io.js', 'checks.js', 'oldcodes.js', 'sample.js', 'xlsx.js', 'app.js']]
html = html.replace('/*CSS*/', r(f'{S}/style.css'))
html = html.replace('<script>/*LIBS*/</script>', '\n'.join('<script>' + safe(x) + '\n</script>' for x in libs))
html = html.replace('<script>/*APP*/</script>', '<script>' + safe('\n'.join(app)) + '</script>')
out = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '../../ASC-Truss.html')
open(out, 'w', encoding='utf-8', newline='\n').write(html.replace('\r\n', '\n'))  # same bytes on Windows and CI
print(out, os.path.getsize(out) // 1024, 'KB')
