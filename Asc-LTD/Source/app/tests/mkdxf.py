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
doc.saveas('/mnt/project-files/Asc-tools/Asc-LTD/Samples/Sample_Floor_Plan.dxf')
print('ok')
