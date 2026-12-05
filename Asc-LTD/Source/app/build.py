"""Build LoadTakedown.html: python3 build.py [out.html]  (default ../../LoadTakedown.html)"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'shared'))
from build_data import asc_data_js
os.chdir(os.path.dirname(os.path.abspath(__file__)))
S = 'src'; L = '../libs'
def r(p): return open(p, encoding='utf-8').read()
def safe(js): return js.replace('</script', '<\\/script')
html = r(f'{S}/index.html')
libs = [r('node_modules/exceljs/dist/exceljs.min.js'), r('node_modules/dxf-parser/dist/dxf-parser.js'), r(f'{L}/pdfjs/package/build/pdf.min.js')]
app = [asc_data_js()] + [r(f'{S}/{f}') for f in ['engine.js', 'legacy.js', 'dxf.js', 'xlsx.js', 'reactions.js', 'rev.js', 'app.js']]
html = html.replace('/*CSS*/', r(f'{S}/style.css'))
libblock = '</script>\n'.join('<script>' + safe(x) + '\n' for x in libs)
libblock = libblock[len('<script>'):]  # template already has opening tag
html = html.replace('/*LIBS*/', libblock)
html = html.replace('<script>/*APP*/</script>', '<script type="text/plain" id="pdfworker">' + safe(r(f'{L}/pdfjs/package/build/pdf.worker.min.js')) + '</script>\n<script>' + safe('\n'.join(app)) + '</script>')
out = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '../../LoadTakedown.html')
open(out, 'w', encoding='utf-8', newline='\n').write(html.replace('\r\n', '\n'))  # same bytes on Windows and CI
print(out, os.path.getsize(out) // 1024, 'KB')
