# PROTOTYPE (#4304), throwaway: one built page as one file, for an artifact.
import base64, mimetypes, pathlib, re, sys
build = pathlib.Path('build'); html = (build / 'prototype-help-2.html').read_text()
def data(url):
    f = build / re.sub(r'^(\./|\.\./|/)+', '', url.split('?')[0])
    if not f.is_file(): f = next(build.rglob(pathlib.Path(url).name))
    mime = {'.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'}.get(f.suffix) or mimetypes.guess_type(f.name)[0]
    return f'data:{mime};base64,' + base64.b64encode(f.read_bytes()).decode()
def css(m):
    href = re.search(r'href="([^"]+)"', m[0])[1]
    text = next(build.rglob(pathlib.Path(href).name)).read_text()
    return '<style>' + re.sub(r'url\(["\']?(?!data:)([^)"\']+)["\']?\)', lambda u: f'url({data(u[1])})', text) + '</style>'
html = re.sub(r'<link[^>]+rel="stylesheet"[^>]*>', css, html)
html = re.sub(r'<link[^>]+(modulepreload|preload|icon)[^>]*>', '', html)
html = re.sub(r'(<img[^>]*src=")(?!data:)([^"]+)"', lambda m: m[1] + data(m[2]) + '"', html)
html = re.sub(r'href="/[^"]*"', 'href="#"', html)
pathlib.Path(sys.argv[1]).write_text(html); print(len(html), re.findall(r'<script[^>]*>', html))
