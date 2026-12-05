import ezdxf
doc=ezdxf.new('R2010'); doc.header['$INSUNITS']=4
msp=doc.modelspace()
for n,c in [('S-GRID',1),('S-COLS',2),('S-WALL',3),('S-SLAB',4),('S-TEXT',7)]: doc.layers.add(n,color=c)
xs=[0,6200,12400,18600,24800,31000]; xn='ABCDEF'
ys=[0,5000,10000,15000,20000]; yn='12345'
for x,n in zip(xs,xn):
    msp.add_line((x,-2500),(x,22500),dxfattribs={'layer':'S-GRID'})
    msp.add_circle((x,23300),800,dxfattribs={'layer':'S-GRID'})
    msp.add_text(n,height=700,dxfattribs={'layer':'S-GRID'}).set_placement((x,23300),align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)
for y,n in zip(ys,yn):
    msp.add_line((-2500,y),(33500,y),dxfattribs={'layer':'S-GRID'})
    msp.add_circle((-3300,y),800,dxfattribs={'layer':'S-GRID'})
    msp.add_text(n,height=700,dxfattribs={'layer':'S-GRID'}).set_placement((-3300,y),align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)
blk=doc.blocks.new('COL_300x300',base_point=(0,0))
blk.add_lwpolyline([(-150,-150),(150,-150),(150,150),(-150,150)],close=True)
blk2=doc.blocks.new('COL_225x600',base_point=(0,0))
blk2.add_lwpolyline([(-112.5,-300),(112.5,-300),(112.5,300),(-112.5,300)],close=True)
core=(12400,18600,5000,10000)
for x in xs:
    for y in ys:
        if core[0]<=x<=core[1] and core[2]<=y<=core[3]: continue
        name='COL_300x300' if (x in (0,31000) or y in (0,20000)) else 'COL_225x600'
        msp.add_blockref(name,(x,y),dxfattribs={'layer':'S-COLS'})
# a circular column
msp.add_circle((15500,15000),200,dxfattribs={'layer':'S-COLS'})
# core walls: closed rectangles 250 thick
def rect(x1,y1,x2,y2): msp.add_lwpolyline([(x1,y1),(x2,y1),(x2,y2),(x1,y2)],close=True,dxfattribs={'layer':'S-WALL'})
rect(12400-125,5000,12400+125,10000)   # west wall
rect(18600-125,5000,18600+125,10000)   # east wall
rect(12400+125,5000-125,18600-125,5000+125) # south
# north wall as parallel line pair (as some exports do)
msp.add_line((12525,9875),(15000,9875),dxfattribs={'layer':'S-WALL'}); msp.add_line((12525,10125),(15000,10125),dxfattribs={'layer':'S-WALL'})
# slab outline with a notch
msp.add_lwpolyline([(-300,-300),(31300,-300),(31300,20300),(6200,20300),(6200,15300),(-300,15300)],close=True,dxfattribs={'layer':'S-SLAB'})
msp.add_text('SAMPLE PLAN - NOT A REAL PROJECT',height=500,dxfattribs={'layer':'S-TEXT'}).set_placement((0,-4500))
doc.layers.add('S-LABEL',color=6)
cols=[(x,y) for y in reversed(ys) for x in xs if not (core[0]<=x<=core[1] and core[2]<=y<=core[3])]+[(15500,15000)]
labs=[]
for i,(x,y) in enumerate(cols):
    labs.append(('C%d'%(i+1),x+450,y+350))
labs+= [('W1',12400-600,7500),('W2',18600+350,7500),('W3',15500,5000-650),('W4',13700,10500)]
for t,x,y in labs: msp.add_text(t,height=350,dxfattribs={'layer':'S-LABEL'}).set_placement((x,y))
doc.saveas('/mnt/project-files/Asc-tools/Asc-LTD/Samples/Sample_Floor_Plan_Labelled.dxf')
import json; json.dump({'cols':cols,'labs':labs},open('/tmp/claude-0/-home-claude/e75e29ef-2aac-518a-9666-deeb01a5a905/scratchpad/labs.json','w'))
import matplotlib; matplotlib.use('Agg'); matplotlib.rcParams['pdf.fonttype']=42
import matplotlib.pyplot as plt
fig=plt.figure(figsize=(11.69,8.27)); ax=fig.add_axes([0.05,0.05,0.9,0.9]); ax.set_aspect('equal'); ax.axis('off')
for x in xs: ax.plot([x,x],[-2500,22500],'k-.',lw=0.4)
for y in ys: ax.plot([-2500,33500],[y,y],'k-.',lw=0.4)
for x,y in cols: ax.add_patch(plt.Rectangle((x-150,y-150),300,300,color='k'))
for w in [(12275,5000,250,5000),(18475,5000,250,5000),(12525,4875,5950,250),(12525,9875,2475,250)]: ax.add_patch(plt.Rectangle(w[:2],w[2],w[3],color='grey'))
for t,x,y in labs: ax.text(x,y,t,fontsize=7)
ax.set_xlim(-4000,34500); ax.set_ylim(-3500,24000)
fig.savefig('/mnt/project-files/Asc-tools/Asc-LTD/Samples/Sample_Plan_Labelled.pdf')
print('ok',len(cols))
print('ok')
