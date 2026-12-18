"""Extract the fixed test set, preserving the original 4:3 framing."""
from pathlib import Path
import sys,subprocess,hashlib
from PIL import Image
src=Path(sys.argv[1])
if hashlib.sha256(src.read_bytes()).hexdigest()!='35836c652389f5edcdf4da28791a7d331dbee73ecf027a88d29eaa7468b019a4':
    raise ValueError('Use TheGreatTrainRobbery_555 MP4 derivative')
sheet=Image.new('RGB',(960,8*240))
folder=Path('evaluation/accuracy/frames')
folder.mkdir(exist_ok=True,parents=True)
for i,start in enumerate([22,193,349,404,470,690,80,550]):
    for j in range(3):
        path=folder/f'{i}-{j}.jpg'
        subprocess.run(['ffmpeg','-v','error','-y','-ss',str(start+j*1.5),'-i',str(src),'-frames:v','1','-vf','scale=320:240',str(path)],check=True)
        sheet.paste(Image.open(path),(320*j,240*i))
sheet.resize((750,1500)).save('evaluation/accuracy/frames.jpg',quality=91)
