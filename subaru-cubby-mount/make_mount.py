"""2015-2019 Subaru Legacy console pocket (the small tray between the shifter and
the cupholder) plug with a 22mm ball on top for the Quad Lock dual pivot arm.

Edit PARAMETERS, then run: python3 make_mount.py
Outputs cubby_mount.stl and fit_test.stl next to this file.
Print upright (ball on top), no supports.
"""
import os
import numpy as np
import manifold3d as m3d
import trimesh

# ---------------- PARAMETERS (mm) ----------------
POCKET_L      = 76.46   # long side of the opening (measured)
POCKET_W      = 47.65   # short side of the opening (measured)
POCKET_DEPTH  = 42.6    # opening to floor (measured)
CORNER_R      = 7.0     # corner radius of the opening (estimated from photo)
CLEARANCE     = 0.3     # gap per side; raise if too tight, lower if loose
FLOOR_GAP     = 2.0     # stop short of the floor so the top lip carries the load
RIB_H         = 0.5     # crush ribs on the two short ends
LIP           = 2.5     # top lip overhang onto the trim
LIP_T         = 3.0     # top lip thickness
BALL_D        = 22.0    # Quad Lock arm ball
NECK_D        = 16.0    # neck diameter, keep it fat
NECK_LEN      = 8.0     # gap from lip top to bottom of ball, room for the clamp
FIT_TEST_H    = 12.0    # height of the fit test ring below the lip
# -------------------------------------------------


def rounded_rect(l, w, r):
    r = min(r, l / 2 - 0.01, w / 2 - 0.01)
    return m3d.CrossSection.square([l - 2 * r, w - 2 * r], center=True).offset(
        r, m3d.JoinType.Round, circular_segments=64)


def build(full=True):
    c = CLEARANCE
    body_h = (POCKET_DEPTH - FLOOR_GAP) if full else FIT_TEST_H
    plug_l, plug_w = POCKET_L - 2 * c, POCKET_W - 2 * c
    # plug runs from z = -body_h up to z = 0 (z = 0 is the trim surface)
    plug = m3d.Manifold.extrude(rounded_rect(plug_l - 2 * RIB_H, plug_w, CORNER_R - c), body_h
                                ).translate([0, 0, -body_h])
    # vertical crush ribs on the short ends, 3 per end
    for sx in (-1, 1):
        for y in (-plug_w / 4, 0, plug_w / 4):
            rib = m3d.Manifold.cylinder(body_h - 3, RIB_H * 2, circular_segments=24)
            plug += rib.translate([sx * (plug_l / 2 - RIB_H * 2), y, -body_h + 1.5])
    # lip with 45 degree chamfer underneath so it prints without supports
    lip_l, lip_w = POCKET_L + 2 * LIP, POCKET_W + 2 * LIP
    lip_top = m3d.Manifold.extrude(rounded_rect(lip_l, lip_w, CORNER_R + LIP), LIP_T - LIP)\
        .translate([0, 0, LIP])
    lip_cham = m3d.Manifold.extrude(rounded_rect(plug_l, plug_w, CORNER_R - c), LIP,
                                    scale_top=[lip_l / plug_l, lip_w / plug_w])
    part = plug + lip_top + lip_cham
    if full:
        r = BALL_D / 2
        top = LIP_T
        fillet = m3d.Manifold.cylinder(4, NECK_D / 2 + 5, NECK_D / 2, circular_segments=96)
        neck = m3d.Manifold.cylinder(NECK_LEN + r, NECK_D / 2, circular_segments=96)
        ball = m3d.Manifold.sphere(r, circular_segments=128).translate([0, 0, NECK_LEN + r])
        part += (fillet + neck + ball).translate([0, 0, top - 0.5])
    else:
        # fit test is an open frame: just the walls and lip, prints in minutes
        hole = m3d.Manifold.extrude(rounded_rect(plug_l - 6, plug_w - 6, CORNER_R - 3), 100)
        part -= hole.translate([0, 0, -50])
    return part


def save(man, path):
    mesh = man.to_mesh()
    tm = trimesh.Trimesh(vertices=np.array(mesh.vert_properties)[:, :3],
                         faces=np.array(mesh.tri_verts))
    tm.export(path)
    return tm


here = os.path.dirname(os.path.abspath(__file__))
for name, full in (("cubby_mount.stl", True), ("fit_test.stl", False)):
    tm = save(build(full), os.path.join(here, name))
    print(name, "watertight:", tm.is_watertight, "size mm:", np.round(tm.extents, 2),
          "volume cm3:", round(tm.volume / 1000, 1))
