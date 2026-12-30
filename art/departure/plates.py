"""Layered linocut for 离乡. Run with a directory for the working sheets."""
import cairo, math, random, sys
from pathlib import Path
from PIL import Image, ImageColor
import numpy as np
from scipy.ndimage import map_coordinates

root=Path(sys.argv[1])
root.mkdir(exist_ok=True,parents=True)
W,H=3200,2000
surf=cairo.ImageSurface(cairo.FORMAT_ARGB32,W,H)
g=cairo.Context(surf)
g.scale(2,2)
R=random.uniform
pick=random.choice
def color(s,a=1):
    if isinstance(s,str):g.set_source_rgba(*(v/255 for v in ImageColor.getrgb('#'+s)),a)
    else:g.set_source(s)
def path(points):
    g.new_path()
    for p in points:
        if len(p)==2:g.line_to(*p)
        else:g.curve_to(*p)
def poly(points,c,a=1):
    path(points);g.close_path();color(c,a);g.fill()
def line(p,c,w=1,a=1):
    path(p);color(c,a);g.set_line_width(w);g.stroke()
def wash(y,h,colors):
    grad=cairo.LinearGradient(0,y,0,h)
    for i,c in enumerate(colors):grad.add_color_stop_rgb(i/(len(colors)-1),*(v/255 for v in ImageColor.getrgb('#'+c)))
    return grad
def broken(points,scale=1):
    out=[]
    for (x,y),(X,Y) in zip(points,points[1:]):
        out.append((x,y))
        n=int(math.hypot(X-x,Y-y)/9)
        for j in range(1,n):
            u=j/n
            out.append((x+u*(X-x)+R(-1,1)*scale,y+u*(Y-y)+R(-1,1)*scale))
    return out+[points[-1]]
def ice(ridge,floor):
    g.save()
    silhouette=broken(ridge,1.75)+[(ridge[-1][0],floor),(ridge[0][0],floor)]
    poly(silhouette,wash(20,floor,['e6f6e4','91d5dc','407fa5','184676','152d59']))
    path(silhouette);g.clip()
    dark='172e58'; cobalt='224974'; cyan='5dc6cc'; pale='bceae3'; white='fff8cd'
    # Each buttress has its own cleavage angle, strata, snow cap and fracture lines.
    for i,((x,y),(X,Y)) in enumerate(zip(ridge,ridge[1:])):
        w=X-x
        if w<=0: continue
        h=floor-y
        u=R(.22,.8)
        a=x+w*u
        b=y+(Y-y)*u
        tilt=R(-.41,.1)
        bottom=x+tilt*h
        edge=X+tilt*(floor-Y)
        sun=(Y-y)>4
        v=R(.06,.33)
        base=pick(['3a719a','4c91ad','468cb0','366c95']) if sun else pick(['224a78','38668e','29618e','293f6a'])
        poly([(x,y-4),(X,Y-4),(edge+6,floor),(bottom-2,floor)],base,.9)
        poly([(x,y),(a,b),(a+tilt*h*.47,b+h*.51),(bottom,floor)],pick([dark,'194874','242f59','25406c']),.67)
        poly([(a,b),(X,Y),(edge,floor),(edge-w*.78,floor-h*.14),(a+tilt*h*.56,b+h*.57)],pick([cyan,'8bdcde','2a82a0','57b8c2']),.46 if sun else .2)
        for j in range(int(w*.57)+2):
            z=R(0,1);px=x+w*z;py=y+(Y-y)*z
            D=(floor-py)*R(.07,1.1); fw=R(1,11)
            off=R(-.04,.04)+tilt
            p=py+R(0,max(0,floor-py-D))
            px+=off*(p-py)
            c=pick([dark,cobalt,dark,'87e0e5','8ecbd6','277aa0'])
            poly([(px,p),(px+fw,p+R(-12,11)),(px+off*D*.45+fw*.35,p+D*.45),(px+off*D,p+D),(px+off*D*.6-fw*.2,p+D*.6)],c,R(.19,.74))
        for j in range(int(w*.12)+2):
            z=R(0,1);sx=x+w*z;sy=y+(Y-y)*z
            L=R(6,90);k=R(.2,.7)
            line([(sx,sy),(sx+tilt*L*k,sy+L*k),(sx+tilt*L+R(-6,4),sy+L)],pick([pale,white,cyan]),R(.3,1.45),R(.28,.82))
        # pale strata, folded snow cornices and reflected cyan at the waterline
        poly([(x,y-6),(X,Y-6),(X-5,Y+h*v*.32),(a-4,b+h*v),(x-2,y+h*v*.58)],pick([pale,'a7dfea','76b5c7','8cd4dc']),.93)
        poly([(x,y-4),(X,Y-4),(a,b+h*v*.35),(x+4,y+h*v*.18)],white if sun else 'd0eddc')
        if sun:
            poly([(X,Y-1),(X-3,Y+22),(a,b+h*v*.32),(x,y)],'ffc780',.85)
    for _ in range(600):
        x=R(0,1550);y=R(floor-58,floor+12);w=R(5,96)
        poly([(x,y),(x+w*.21,y-R(0,19)),(x+w*.34,y-R(0,8)),(x+w,y-1),(x+w*.5,y+4)],pick([dark,'148b9a','59d3d3','1e6792']),R(.13,.58))
    g.restore()
    line(broken(ridge,.9),white,2.5,.88)
    line([(ridge[0][0],floor-1),(ridge[-1][0],floor-1)],'a7f6e9',2,.86)

def mountain():
    random.seed(397)
    ridge=[(4,449),(46,425),(79,424),(113,386),(141,378),(157,333),(195,326),(227,298),(249,306),(275,258),(310,233),(367,221),(408,190),(416,165),(445,154),(458,110),(486,105),(526,45),(549,35),(591,99),(620,91),(651,158),(680,171),(688,217),(731,235),(764,281),(790,287),(803,325),(849,347),(878,310),(900,274),(950,270),(980,231),(1035,194),(1050,144),(1083,135),(1108,164),(1126,161),(1153,203),(1172,215),(1198,211),(1217,256),(1249,270),(1281,253),(1300,210),(1318,214),(1340,184),(1362,241),(1398,262),(1412,318),(1425,337),(1425,462)]
    ice(ridge,465)
    # Large cut faces connecting the separate vertical columns.
    for points,c,a in [
        ([(195,326),(458,110),(414,229),(342,264),(300,310),(153,373)],'b3e3e8',.77),
        ([(155,373),(342,264),(290,335),(230,357),(133,432)],'5287a4',.88),
        ([(548,37),(581,161),(489,287),(508,169),(462,204)],'194c76',.82),
        ([(548,37),(519,156),(404,274),(455,145)],'ecf9e3',.83),
        ([(548,37),(504,132),(458,163),(487,107)],'fff6d6',.94),
        ([(549,35),(595,185),(622,232),(596,146)],'ffbd87',.83),
        ([(485,203),(506,174),(464,326),(306,410)],'72ced5',.54),
        ([(306,410),(430,350),(464,326),(371,427),(238,451)],'174772',.69),
        ([(619,94),(681,208),(746,284),(671,230)],'e7f6db',.74),
        ([(406,190),(459,111),(425,199),(360,238)],'83c6d8',.9),
        ([(960,268),(1082,136),(1011,281),(901,337)],'c4e6e3',.77),
        ([(1084,135),(1134,247),(1060,359),(1089,211)],'193761',.7),
        ([(1132,245),(1197,212),(1151,278),(1110,352)],'9cd1dc',.64),
        ([(1339,185),(1366,261),(1398,264),(1411,320),(1341,272)],'ffba79',.8),
        ([(1424,334),(1424,462),(1413,413)],'ffc277',.94)
    ]:poly(broken(points),c,a)
    for x,y,dx,dy in [(524,72,-107,174),(473,158,-134,124),(432,194,-185,125),(579,160,-95,138),(491,252,-165,167),(1064,166,-151,151),(1096,208,-26,146),(1342,224,-73,106)]:
        for _ in range(64):
            u=R(0,.82);v=R(.02,.23);ax=x+dx*u+R(-9,13);ay=y+dy*u
            line([(ax,ay),(ax+dx*v,ay+dy*v)],pick(['fff5d3','a7edf2','1d6587']),R(.3,1.7),R(.16,.78))
    for i in range(3):
        g.save();g.translate([59,517,1164][i],[382,328,379][i])
        g.scale([.65,1.32,.82][i],[.81,1.37,.86][i])
        ice([(0,99),(14,79),(37,78),(57,56),(71,54),(88,39),(109,44),(128,24),(155,8),(169,22),(185,30),(197,62),(223,65),(251,89),(279,98)],100)
        g.restore()

def cloud(x,y,w,h,tone):
    g.save();g.translate(x,y);g.scale(w/500,h/100)
    pts=[(0,0),(55,-1,102,-4,132,-15),(149,-18,164,-32,184,-24),(207,-37,212,-57,244,-45),(249,-66,276,-76,289,-66),(313,-99,367,-124,385,-68),(415,-77,410,-40,430,-46),(450,-36,441,-20,467,-17),(478,-6,490,-6,500,-5),(436,-3),(376,-6),(318,-3),(280,-8),(254,-3),(195,-6),(121,0)]
    for i,c in enumerate(tone):
        g.save();g.translate(6*i,-[0,4,14,28][i]);g.scale(1-i*.016,1-i*.09);poly(pts,c);g.restore()
    g.restore()
def sky():
    random.seed(146)
    g.save();g.translate(0,480);g.rectangle(0,0,1600,510);g.clip()
    tones=['ffdf95','f88970','a4566b','563e65'] if warm else ['ffeaad','f8b787','a87886','635477']
    for x,y,w,h in [(-230,184,980,212),(572,111,840,184),(1550,238,-694,188),(1630,155,-931,223),(-289,83,1280,226),(-125,307,555,64),(1708,334,-605,78)]:
        cloud(x,y,w,h,tones)
    for _ in range(36):
        x=R(-30,1590);y=R(109,363)
        if 610<x<1120 and y>210:continue
        cloud(x,y,R(88,298),R(6,25),tones[:2 if y>217 else 3])
    for _ in range(144):
        x=R(-100,1590);y=R(42,410);w=R(12,215)
        if y>325 and 645<x<1045:continue
        poly([(x,y),(x+w*.65,y-R(1,6)),(x+w,y-2),(x+w*.38,y+1)],pick(tones),R(.16,.69))
    g.restore()

def make():
    mountain();sky()
    surf.flush()
    raw=np.frombuffer(surf.get_data(),np.uint8).reshape(H,W,4)
    arr=np.array(Image.frombytes('RGBa',(W,H),raw[:,:,[2,1,0,3]].tobytes()).convert('RGBA'))
    rng=np.random.default_rng(78)
    def noise(n):
        return np.asarray(Image.fromarray(rng.normal(0,1,(H//n,W//n)).astype('f')).resize((W,H),Image.Resampling.BICUBIC))
    yy,xx=np.indices((H,W),dtype='f')
    coord=[yy+noise(5)*.64+noise(21)*.75,xx+noise(6)*.6+noise(23)*.74]
    grain=noise(1)*6.8+noise(4)*3+noise(16)*2+noise(97)*2+np.sin(.6*xx+.9*yy)*1.8
    for i in range(4):
        p=map_coordinates(arr[:,:,i],coord,order=1,mode='nearest')
        arr[:,:,i]=np.clip(p+grain,0,255) if i<3 else p
    if warm:
        # Re-ink the same engraving for low raking sunlight.
        p=arr[:950,:,:3].astype('f')
        m=p[:,:,0]/255
        p[:,:,0]=p[:,:,0]*.94+28+44*m
        p[:,:,1]=p[:,:,1]*.68+7+33*m
        p[:,:,2]=p[:,:,2]*.8+6
        arr[:950,:,:3]=np.clip(p,0,255)
    return Image.fromarray(arr)
for warm,name in [(False,'ice'),(True,'dusk')]:
    g.set_operator(cairo.OPERATOR_CLEAR);g.paint();g.set_operator(cairo.OPERATOR_OVER)
    make().save(root/(name+'-layers.webp'),quality=92,method=4)
