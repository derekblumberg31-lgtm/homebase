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
POCKET_L      = 79.6    # long side of the opening (measured)
POCKET_W      = 49.27   # short side of the opening (measured)
POCKET_DEPTH  = 41.28   # opening to floor (measured)
CORNER_R      = 7.0     # corner radius of the opening (estimated from photo)
CLEARANCE     = 0.3     # gap per side; raise if too tight, lower if loose
FLOOR_GAP     = 2.0     # stop short of the floor so the top lip carries the load
RIB_H         = 0.5     # crush ribs on the two short ends
LIP           = 2.5     # top lip overhang onto the trim
LIP_T         = 3.0     # top lip thickness
BALL_D        = 22.0    # Quad Lock arm ball
NECK_D        = 10.0    # neck diameter
NECK_LEN      = 15.0    # lip top to bottom of ball
BASE_FILLET   = 5.0     # flare at the base, neck is 20mm wide where it meets the lip
BALL_FILLET   = 1.5     # collar where the neck meets the ball    # gap from lip top to bottom of ball, room for the clamp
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
        rn = NECK_D / 2
        ball_cz = NECK_LEN + r                 # ball center above lip top
        # neck profile (radius, height) revolved into a solid:
        # big concave fillet at the base, straight 10mm section, small collar into the ball
        pts = [(0, -1.0), (rn + BASE_FILLET, -1.0)]
        for i in range(25):                    # concave quarter arc, base to neck
            a = np.pi / 2 * i / 24
            pts.append((rn + BASE_FILLET - BASE_FILLET * np.sin(a), BASE_FILLET - BASE_FILLET * np.cos(a)))
        z_join = ball_cz - np.sqrt(r * r - rn * rn)
        rc = rn + BALL_FILLET
        z_collar = ball_cz - np.sqrt(r * r - rc * rc) + 0.3
        pts += [(rn, z_join - 2 * BALL_FILLET), (rc, z_collar), (0, z_collar)]
        neck = m3d.Manifold.revolve(m3d.CrossSection([[(float(x), float(z)) for x, z in pts]]), 128)
        ball = m3d.Manifold.sphere(r, circular_segments=128).translate([0, 0, ball_cz])
        part += (neck + ball).translate([0, 0, top])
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
