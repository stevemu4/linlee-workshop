"""Sanitize the retained source deck, keeping original layout geometry and branding."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from lxml import etree as E
import posixpath, json, copy

SOURCE=Path('/Users/fiora/.codex/skills/generate-project-briefing/assets/peach-store-briefing-reference.pptx')
ROOT=Path(__file__).resolve().parents[1]
NS={'p':'http://schemas.openxmlformats.org/presentationml/2006/main','a':'http://schemas.openxmlformats.org/drawingml/2006/main','r':'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
fixed={1,3,4,10,11,13,28}
z=ZipFile(SOURCE); files={n:z.read(n) for n in z.namelist() if not n.endswith('/')}
frames={}
for i in range(1,29):
    name=f'ppt/slides/slide{i}.xml'; root=E.fromstring(files[name]); frames[str(i)]=[]
    tree=root.find('p:cSld/p:spTree',NS)
    for el in list(tree):
        ids=el.xpath('.//p:cNvPr/@id',namespaces=NS)
        if i==6 and ids and ids[0] in {'10','12'}:
            tree.remove(el)
            continue
        if E.QName(el).localname=='pic':
            off=el.find('.//a:xfrm/a:off',NS)
            brand=off is not None and (int(off.get('y'))>6300000 or int(off.get('x'))>11400000)
            if i not in fixed|{2} and not brand:
                frames[str(i)].append(E.tostring(el).decode())
                tree.remove(el)
    if i not in fixed:
        for t in root.findall('.//a:t',NS):t.text=''
    files[name]=E.tostring(root,xml_declaration=True,encoding='UTF-8',standalone=True)
    rel=f'ppt/slides/_rels/slide{i}.xml.rels'
    rr=E.fromstring(files[rel])
    used=set(root.xpath('//@r:embed|//@r:link',namespaces=NS))
    for e in list(rr):
        typ=e.get('Type','')
        if typ.endswith('/notesSlide') or typ.endswith('/tags') or typ.endswith('/hyperlink') or (typ.endswith('/image') and e.get('Id') not in used):rr.remove(e)
    files[rel]=E.tostring(rr,xml_declaration=True,encoding='UTF-8',standalone=True)
# The inherited personal watermark is not a brand element. Clear all latent
# master/layout placeholders as well, without changing typography or geometry.
for name in list(files):
    if name.endswith('.xml') and name.startswith(('ppt/slideMasters/','ppt/slideLayouts/')):
        root=E.fromstring(files[name])
        for t in root.findall('.//a:t',NS):t.text=''
        for pic in root.findall('.//p:pic',NS):
            ids=pic.xpath('.//p:cNvPr/@id',namespaces=NS)
            if name=='ppt/slideMasters/slideMaster1.xml' and ids==['17']:pic.getparent().remove(pic)
        files[name]=E.tostring(root,xml_declaration=True,encoding='UTF-8',standalone=True)
# Drop all original notes, thumbnails and hidden source data; walk relationships to retain only used parts.
for name in list(files):
    if name.startswith(('ppt/notesSlides/','ppt/notesMasters/','ppt/tags/','ppt/comments/','ppt/commentAuthors','docProps/thumbnail','customXml/')):del files[name]
for name in list(files):
    if name.endswith('.rels'):
        r=E.fromstring(files[name]);base=posixpath.dirname(posixpath.dirname(name))
        for el in list(r):
            target=posixpath.normpath(posixpath.join(base,el.get('Target',''))).lstrip('/')
            part=posixpath.join(base,posixpath.basename(name)[:-5]) if name!='_rels/.rels' else ''
            used_images=set(E.fromstring(files[part]).xpath('//@r:embed|//@r:link',namespaces=NS)) if part in files else None
            if el.get('TargetMode')=='External' or target not in files or (used_images is not None and el.get('Type','').endswith('/image') and el.get('Id') not in used_images):r.remove(el)
        files[name]=E.tostring(r,xml_declaration=True,encoding='UTF-8',standalone=True)
# Unreferenced source images and fonts account for most of the 105 MB source.
used=set()
for name,data in files.items():
    if name.endswith('.rels'):
        base=posixpath.dirname(posixpath.dirname(name))
        for e in E.fromstring(data):used.add(posixpath.normpath(posixpath.join(base,e.get('Target',''))).lstrip('/'))
for name in list(files):
    if name.startswith(('ppt/media/','ppt/embeddings/')) and name not in used:del files[name]
ct=E.fromstring(files['[Content_Types].xml'])
for e in list(ct):
    if e.get('PartName') and e.get('PartName').lstrip('/') not in files:ct.remove(e)
files['[Content_Types].xml']=E.tostring(ct,xml_declaration=True,encoding='UTF-8',standalone=True)
# Drop personal author metadata from the reusable package.
files['docProps/core.xml']=b'<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"/>'
out=ROOT/'public/briefing-template.pptx';out.parent.mkdir(exist_ok=True)
with ZipFile(out,'w',ZIP_DEFLATED) as dest:
    for name,data in files.items():dest.writestr(name,data)
(ROOT/'lib/image-frames.json').write_text(json.dumps(frames,ensure_ascii=False))
print('sanitized template',out.stat().st_size)
