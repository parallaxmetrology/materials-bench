from pathlib import Path
from PIL import Image
import json,hashlib
B=Path.cwd();C=B/'corpus/palette-knife'
urls=json.loads((C/'image-urls.json').read_text())
rows=[
('stream','The Stream (Le Ruisseau du Puits-Noir; vallée de la Loue)','Gustave Courbet','1855','National Gallery of Art','1943.15.2','https://www.nga.gov/artworks/30231-stream-le-ruisseau-du-puits-noir-vallee-de-la-loue','The museum describes irregular pigment layers applied with a palette knife.',None),
('valley','The Valley of Ornans','Gustave Courbet','1858','Saint Louis Art Museum','74:1937','https://www.slam.org/collection/objects/33978/','The museum describes bold palette-knife application.',None),
('loue','The Source of the Loue','Gustave Courbet','1864','The Metropolitan Museum of Art','29.100.122','https://www.metmuseum.org/art/collection/search/436023','Museum audio describes knife application for the rock face and cascading water.',(4,4,1196,836)),
('uncle',"Antoine Dominique Sauveur Aubert, the Artist’s Uncle",'Paul Cézanne','1866','The Metropolitan Museum of Art','53.140.1','https://www.metmuseum.org/art/collection/search/435870','The museum explicitly identifies paint applied directly with a palette knife.',(18,19,959,1179)),
('beach','Beach in Normandy','Gustave Courbet','c. 1872/1875','National Gallery of Art','1963.10.10','https://www.nga.gov/artworks/46485-beach-normandy','NGA French Painting teaching packet identifies the knife-rendered craggy cliffs. Packet uses an older date, c. 1869.',None),
('portrait','Portrait of Anthony Valabrègue','Paul Cézanne','1869–1871','The J. Paul Getty Museum','85.PA.45','https://www.getty.edu/art/collection/object/103RGP','Getty text describes palette knife application and mixing directly on canvas.',(23,22,1003,1178))]
manifest=[]
for i,(key,title,artist,date,museum,acc,url,evidence,crop) in enumerate(rows):
 split='train' if i<4 else 'heldout'; im=Image.open(C/(key+'.jpg')).convert('RGB')
 item=dict(id=key,title=title,artist=artist,date=date,collection=museum,accession=acc,source=url,medium_text='Oil on canvas',license='Getty Open Content' if key=='portrait' else 'Public Domain',technique=evidence,technique_source=url,split=split,image_url=urls[key],downloaded='2026-12-09',original_sha256=hashlib.sha256((C/(key+'.jpg')).read_bytes()).hexdigest(),crop=list(crop) if crop else None)
 if key=='beach': item['technique_source']='https://www.nga.gov/sites/default/files/migrate_images/content/dam/ngaweb/education/learning-resources/teaching-packets/pdfs/french-painting-tp.pdf'
 if key=='portrait':item['technique_source']='https://artsandculture.google.com/asset/portrait-of-anthony-valabr%C3%A8gue-paul-c%C3%A9zanne/YQGJT09pbLPLTQ'
 if crop:im=im.crop(crop)
 im.thumbnail((1200,1200),Image.Resampling.LANCZOS)
 book=B/'books'/('palette-knife' if split=='train' else 'palette-knife-heldout');book.mkdir(exist_ok=True)
 f=book/(key+'.look.png');im.save(f);item['look_sha256']=hashlib.sha256(f.read_bytes()).hexdigest();manifest.append(item)
 if split=='heldout':im.save(B/'learned/colour'/('knife-'+key+'.png'))
for split,d in [('train','palette-knife'),('heldout','palette-knife-heldout')]:
 (B/'books'/d/'things.json').write_text(json.dumps([r for r in manifest if r['split']==split],indent=2,ensure_ascii=False)+'\n')
(C/'manifest.json').write_text(json.dumps(dict(protocol='knife-pilot-1',frozen_before_training=True,split_unit='whole artwork; no crops cross the split',limitations='Four mixed knife/brush works from two artists. No recovered stroke order or pressure. Heldout means unseen works, not unseen artists.',artworks=manifest),indent=2,ensure_ascii=False)+'\n')
p=B/'learned/colour/index.json';index=json.loads(p.read_text())
for k,name in [('beach','Courbet, Beach in Normandy (knife held-out)'),('portrait','Cézanne, Anthony Valabrègue (knife held-out)')]:
 entry=dict(file='knife-'+k+'.png',name=name)
 if not any(x['file']==entry['file'] for x in index):index.append(entry)
p.write_text(json.dumps(index,indent=1,ensure_ascii=False)+'\n')
