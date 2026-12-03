"""BUM Subaru Outback 5th gen cradle v5 BASE + 22mm Quad Lock ball.

The v5 base is a 2mm flange (91 x 75.75) with an 8mm deep collar (78.3 x 49.8)
that plugs into the console pocket. 8mm of grip is too shallow for a phone on
an arm, so the collar continues down as a solid plug sized to the measured
pocket, and the ball goes on top of the flange.

Usage: python3 make_v5_ball.py path/to/BUM_..._v5_base.STL
"""
import os, sys
import numpy as np
import manifold3d as m3d
import trimesh

POCKET_L, POCKET_W, POCKET_DEPTH = 79.6, 49.27, 41.28   # measured
CLEARANCE, FLOOR_GAP = 0.3, 2.0
BALL_D, NECK_D, NECK_LEN = 22.0, 10.0, 15.0
BASE_FILLET, BALL_FILLET = 5.0, 1.5

src = trimesh.load(sys.argv[1]); src.merge_vertices()
assert src.is_watertight
v = src.vertices
to_m = lambda tm: m3d.Manifold(m3d.Mesh(vert_properties=np.asarray(tm.vertices, np.float32),
                                        tri_verts=np.asarray(tm.faces, np.uint32)))
base = to_m(src)
FL_TOP, FL_BOT = v[:, 1].max(), 20.1             # flange faces (y)
col = v[v[:, 1] < FL_BOT - 0.2]                  # collar vertices
cx, cz = (col[:, 0].min() + col[:, 0].max()) / 2, (col[:, 2].min() + col[:, 2].max()) / 2

# fill the original collar solid (convex hull of collar + flange footprint inside it)
col_hull = to_m(trimesh.Trimesh(vertices=np.vstack([col, col * [1, 0, 1] + [0, FL_BOT + 0.5, 0]])).convex_hull)

# deeper plug sized to the measured pocket, rounded corners taken from the collar outline
from scipy.spatial import ConvexHull
xz = col[:, [0, 2]] - [cx, cz]
ring = xz[ConvexHull(xz).vertices]
L, W = POCKET_L - 2 * CLEARANCE, POCKET_W - 2 * CLEARANCE
ring = ring * [L / np.ptp(ring[:, 0]), W / np.ptp(ring[:, 1])]
depth = POCKET_DEPTH - FLOOR_GAP                  # measured from flange underside
plug = m3d.Manifold.extrude(m3d.CrossSection([ring.tolist()]), depth + 1)
# extrude runs along +Z in (x, z_section); map section Y -> world Z, extrude Z -> world -Y
plug = plug.rotate([90, 0, 0]).translate([cx, FL_BOT + 1, cz])

# ball stud on the flange top face
r, rn = BALL_D / 2, NECK_D / 2
ball_cz = NECK_LEN + r
pts = [(0, -1.0), (rn + BASE_FILLET, -1.0)]
for i in range(25):
    a = np.pi / 2 * i / 24
    pts.append((rn + BASE_FILLET - BASE_FILLET * np.sin(a), BASE_FILLET - BASE_FILLET * np.cos(a)))
z_join = ball_cz - np.sqrt(r * r - rn * rn)
rc = rn + BALL_FILLET
pts += [(rn, z_join - 2 * BALL_FILLET), (rc, ball_cz - np.sqrt(r * r - rc * rc) + 0.3),
        (0, ball_cz - np.sqrt(r * r - rc * rc) + 0.3)]
stud = m3d.Manifold.revolve(m3d.CrossSection([[(float(a), float(b)) for a, b in pts]]), 128)
stud += m3d.Manifold.sphere(r, circular_segments=128).translate([0, 0, ball_cz])
stud = stud.rotate([-90, 0, 0]).translate([cx, FL_TOP, cz])   # point +Y (up out of the flange)

part = base + col_hull + plug + stud
mesh = part.to_mesh()
out = trimesh.Trimesh(np.array(mesh.vert_properties)[:, :3], np.array(mesh.tri_verts))
out.merge_vertices()
out = max(out.split(only_watertight=False), key=lambda b: len(b.faces))   # drop zero-area slivers
out.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [1, 0, 0]))  # +Y -> +Z
out.apply_translation(-out.bounds[0])
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "v5_ball_mount.stl")
out.export(path)
print("watertight:", out.is_watertight, "size mm:", out.extents.round(2), "volume cm3:", round(out.volume / 1000, 1))
