cd shots && python3 -c "
from PIL import Image
ims=[Image.open('hand_'+n+'.png').resize((640,400)) for n in ['front','side','top','back']]
W=Image.new('RGB',(1280,800))
for k,im in enumerate(ims): W.paste(im,((k%2)*640,(k//2)*400))
W.save('grid_hand.png')"
