import os
S='src'; L='../libs'
def r(p): return open(p,encoding='utf-8').read()
def safe(js): return js.replace('</script','<\\/script')
html=r(f'{S}/index.html')
libs=[r('node_modules/exceljs/dist/exceljs.min.js'), r('node_modules/dxf-parser/dist/dxf-parser.js'), r(f'{L}/pdfjs/package/build/pdf.min.js')]
app=[r(f'{S}/engine.js'), r(f'{S}/legacy.js'), r(f'{S}/dxf.js'), r(f'{S}/xlsx.js'), r(f'{S}/reactions.js'), r(f'{S}/rev.js'), r(f'{S}/app.js')]
html=html.replace('/*CSS*/', r(f'{S}/style.css'))
libblock='</script>\n'.join('<script>'+safe(x)+'\n' for x in libs)
libblock=libblock[len('<script>'):]  # template already has opening tag
html=html.replace('/*LIBS*/', libblock)
html=html.replace('<script>/*APP*/</script>', '<script type="text/plain" id="pdfworker">'+safe(r(f'{L}/pdfjs/package/build/pdf.worker.min.js'))+'</script>\n<script>'+safe('\n'.join(app))+'</script>')
out='/mnt/project-files/Asc-tools/Asc-LTD/LoadTakedown.html'
open(out,'w',encoding='utf-8').write(html)
print(out, os.path.getsize(out)//1024,'KB')
