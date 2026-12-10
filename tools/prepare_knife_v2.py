from pathlib import Path
from PIL import Image
import json,hashlib,shutil
B=Path(__file__).resolve().parents[1];C=B/'corpus/palette-knife-v2';book=B/'books/palette-knife-v2';book.mkdir(exist_ok=True)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
old=json.loads((B/'corpus/palette-knife/manifest.json').read_text())['artworks'];rows=[]
for r in old:
 if r['split']=='train':
  r=dict(r);r['split']='train';shutil.copy2(B/'books/palette-knife'/(r['id']+'.look.png'),book/(r['id']+'.look.png'));rows.append(r)
urls=json.loads((C/'image-urls.json').read_text())
new=[('monk','Antoine Dominique Sauveur Aubert, as a Monk','Paul Cézanne','1866','The Metropolitan Museum of Art','1993.400.1','https://www.metmuseum.org/art/collection/search/435869','The Met identifies this portrait series with thick palette-knife application.','Public Domain','train'),('grotto','Grotto of Sarrazine near Nans-sous-Sainte-Anne','Gustave Courbet','about 1864','The J. Paul Getty Museum','2004.47','https://www.getty.edu/art/collection/object/1096PR','Getty identifies knife application and scraping with brush mixing.','Public-domain artwork; Getty museum image','train'),('nga-portrait','Antony Valabrègue','Paul Cézanne','1866','National Gallery of Art','1970.35.1','https://www.nga.gov/artworks/52389-antony-valabregue','NGA explicitly describes knife-painted facial pigment and brush-painted fists.','Public Domain','test'),('flowers','Bouquet of Flowers in a Vase','Gustave Courbet','1862','The J. Paul Getty Museum','85.PA.168','https://www.getty.edu/art/collection/object/103RGW','Getty CONA record describes oil on canvas, palette knife and brush.','Public-domain artwork; Getty museum image','test')]
for key,title,artist,date,museum,acc,url,evidence,license,split in new:
 im=Image.open(C/(key+'.jpg')).convert('RGB');crop=(18,10,1007,1180) if key=='monk' else None
 if crop:im=im.crop(crop)
 im.thumbnail((1400,1400),Image.Resampling.LANCZOS)
 dest=book if split=='train' else B/'books/palette-knife-v2-test';dest.mkdir(exist_ok=True)
 f=dest/(key+'.look.png');im.save(f)
 row=dict(id=key,title=title,artist=artist,date=date,collection=museum,accession=acc,source=url,technique=evidence,technique_source='https://www.getty.edu/cona/CONAFullSubject.aspx?subid=700002170' if key=='flowers' else url,license=license,medium_text='Oil on canvas',split=split,image_url=urls[key],crop=crop,original_sha256=sha(C/(key+'.jpg')),look_sha256=sha(f));rows.append(row)
 if split=='test':shutil.copy2(f,B/'learned/colour'/('knife-'+key+'.png'))
views=[dict(r) for r in rows if r['split']=='train']
for key,box in [('uncle',(.24,.07,.71,.48)),('monk',(.27,.16,.67,.53))]:
 parent=next(r for r in views if r['id']==key);r=dict(parent);r.update(id=key+'-face',title=parent['title']+' — training face crop',parent_artwork=key,crop_normalized=box)
 im=Image.open(book/(key+'.look.png'));im=im.crop(tuple(round(v*(im.width if i%2==0 else im.height)) for i,v in enumerate(box)));im.save(book/(r['id']+'.look.png'));r['look_sha256']=sha(book/(r['id']+'.look.png'));views.append(r)
(book/'things.json').write_text(json.dumps(views,indent=2,ensure_ascii=False)+'\n')
(B/'books/palette-knife-v2-test/things.json').write_text(json.dumps([r for r in rows if r['split']=='test'],indent=2,ensure_ascii=False)+'\n')
(C/'manifest.json').write_text(json.dumps(dict(protocol='knife-detail-2',frozen_before_training=True,artworks=rows,training_artworks=6,training_views=8,development_tests=['beach','portrait'],new_reserved_tests=['nga-portrait','flowers'],notes='Original test works are now development comparisons; neither they nor the new reserved works enter training. All crops stay with their parent artwork. Both artists remain represented in train and test.'),indent=2,ensure_ascii=False)+'\n')
p=B/'learned/colour/index.json';idx=json.loads(p.read_text())
for key,name in [('nga-portrait','Cézanne, Antony Valabrègue NGA (new knife test)'),('flowers','Courbet, Bouquet of Flowers (new knife test)'),('monk','Cézanne, Monk (knife training check)')]:
 f='knife-'+key+'.png'
 if key=='monk':shutil.copy2(book/'monk.look.png',B/'learned/colour'/f)
 if not any(x['file']==f for x in idx):idx.append(dict(file=f,name=name))
p.write_text(json.dumps(idx,indent=1,ensure_ascii=False)+'\n')
