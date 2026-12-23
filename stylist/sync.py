# Copies a photo delivery into the site and adds the stylist notes. Usage: python3 stylist/sync.py <catalogue folder>
import json,shutil,os,sys
C=sys.argv[1].rstrip("/")+"/"; R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+"/"; S=R
d=json.load(open(C+'catalogue.json')); st=json.load(open(R+'stylist/style.json'))
for p in d['pieces']: p['style']=st['pieces'].get(p['id'],{})
ids={p['id'] for p in d['pieces']}
d['front']=st['front']; d['picks']=[k for k in st['picks'] if set(k['pieces'])<=ids]
json.dump(d,open(S+'data/catalogue.json','w'),indent=1,ensure_ascii=False)
for p in d['pieces']+d['looks']:
    for f in list(p.get('images',{}).values())+([p['image']] if 'image' in p else []):
        os.makedirs(os.path.dirname(S+f),exist_ok=True); shutil.copyfile(C+f,S+f)
# Worn layers on the standard photo of thomas, plus small copies for pages that show many looks.
fig=d.get('figure')
if fig:
    from PIL import Image
    for f in [fig['base']]+[x for l in fig['layers'].values() for x in l.values()]:
        im=Image.open(C+f); assert list(im.size)==fig['size'],(f,im.size)
        small='figure/small/'+os.path.splitext(os.path.basename(f))[0]+'.webp'
        os.makedirs(S+'figure/small',exist_ok=True); shutil.copyfile(C+f,S+f)
        im.resize((640,800),Image.LANCZOS).save(S+small,quality=82)
print('no style notes for:',[p['id'] for p in d['pieces'] if not p['style']])
