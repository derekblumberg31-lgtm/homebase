"""Subaru Legacy 2015-2019 cubby insert with a 22mm ball for the Quad Lock dual pivot arm.
Edit the numbers in PARAMETERS, then run: python3 make_mount.py
Outputs cubby_mount.stl and fit_test.stl next to this file.
"""
import math, os
import numpy as np
import manifold3d as m3d
import trimesh

# ---------------- PARAMETERS (mm) ----------------
CUBBY_W_FRONT = 150.0   # PLACEHOLDER: cubby width at opening
CUBBY_W_BACK  = 150.0   # PLACEHOLDER: cubby width at back wall
CUBBY_H       = 45.0    # PLACEHOLDER: cubby height at opening (mat removed)
INSERT_DEPTH  = 60.0    # how far the insert goes in (does not need full depth)
CLEARANCE     = 0.3     # gap per side, ribs take up the slack
WALL          = 3.0     # shell wall thickness
RIB_H         = 0.6     # crush rib height for friction fit
LIP           = 4.0     # front flange overhang past the opening
FLANGE_T      = 5.0     # front flange thickness
BALL_D        = 22.0    # Quad Lock arm ball size
NECK_D        = 14.0    # thick neck so the ball doesn't snap
NECK_LEN      = 10.0    # gap between flange and ball so the clamp clears
BALL_TILT     = 15.0    # degrees the ball points upward
BALL_X        = 0.0     # ball offset left(-)/right(+) from center
# -------------------------------------------------

def box(x, y, z, cx=0, cy=0, cz=0):
    return m3d.Manifold.cube([x, y, z], center=True).translate([cx, cy, cz])

def tapered_block(wf, wb, h, d, y0):
    # y0 = front, y0+d = back; X centered, Z centered
    return m3d.Manifold.extrude(
        m3d.CrossSection([[(-wf/2, y0), (wf/2, y0), (wb/2, y0+d), (-wb/2, y0+d)]]),
        h).translate([0, 0, -h/2])

def rounded_plate(w, h, t, r, y0):
    cs = m3d.CrossSection.square([w-2*r, h-2*r], center=True).offset(r, m3d.JoinType.Round, circular_segments=48)
    # cs in XZ plane: extrude along Y
    return m3d.Manifold.extrude(cs, t).rotate([90, 0, 0]).translate([0, y0+t, 0]).mirror([0,0,0]) if False else \
           m3d.Manifold.extrude(cs, t).rotate([-90, 0, 0]).translate([0, y0, 0])

def build(full=True):
    c = CLEARANCE
    wf, wb, h = CUBBY_W_FRONT-2*c, CUBBY_W_BACK-2*c, CUBBY_H-2*c
    d = INSERT_DEPTH if full else 20.0
    wb_eff = wf + (wb-wf)*d/INSERT_DEPTH
    outer = tapered_block(wf-2*RIB_H, wb_eff-2*RIB_H, h-2*RIB_H, d, 0)
    inner = tapered_block(wf-2*RIB_H-2*WALL, wb_eff-2*RIB_H-2*WALL, h-2*RIB_H-2*WALL, d+2, FLANGE_T*0+WALL)
    body = outer - inner
    # crush ribs on all four outer faces
    ribs = []
    for i in range(3):
        y = d*(i+1)/4
        wl = wf + (wb_eff-wf)*y/d
        for s in (-1, 1):
            ribs.append(m3d.Manifold.cylinder(h-2*RIB_H-6, RIB_H*1.6, circular_segments=24)
                        .translate([0, 0, -(h-2*RIB_H-6)/2]).translate([s*(wl/2-RIB_H*1.6+RIB_H), y, 0]))
            ribs.append(m3d.Manifold.cylinder(wl*0.6, RIB_H*1.6, circular_segments=24)
                        .rotate([0, 90, 0]).translate([-wl*0.3, y, s*(h/2-RIB_H*1.6)]))
    for r in ribs:
        body = body + r
    # front flange (sits outside the opening)
    flange = rounded_plate(CUBBY_W_FRONT+2*LIP, CUBBY_H+2*LIP, FLANGE_T, 4, -FLANGE_T)
    part = body + flange
    if full:
        # ball stud: built along -Y, then tilted upward
        R = BALL_D/2
        base_cone = m3d.Manifold.cylinder(4, NECK_D/2+4, NECK_D/2, circular_segments=64)
        neck = m3d.Manifold.cylinder(NECK_LEN+R, NECK_D/2, circular_segments=64)
        ball = m3d.Manifold.sphere(R, circular_segments=96).translate([0, 0, NECK_LEN+R])
        stud = (base_cone + neck + ball).rotate([90 - BALL_TILT, 0, 0])
        stud = stud.translate([BALL_X, -FLANGE_T+0.5, 0])
        part = part + stud
    return part

def save(man, path):
    mesh = man.to_mesh()
    tm = trimesh.Trimesh(vertices=np.array(mesh.vert_properties)[:, :3], faces=np.array(mesh.tri_verts))
    tm.export(path)
    return tm

here = os.path.dirname(os.path.abspath(__file__))
for name, full in (("cubby_mount.stl", True), ("fit_test.stl", False)):
    tm = save(build(full), os.path.join(here, name))
    print(name, "watertight:", tm.is_watertight, "size mm:", np.round(tm.extents, 1))
