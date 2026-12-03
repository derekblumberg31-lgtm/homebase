"""Turn the BUM Subaru Outback 5th gen phone cradle (v4 75mm x 14mm) into a
Quad Lock ball mount for the 2015-2019 Legacy/Outback console pocket.

The source STL is not watertight, so each section (top bezel, flange, pocket
wedge) is rebuilt as a solid convex hull of its own outline. That fills the
phone slot, keeps the outside shape, and gives a clean printable solid.
Then the same 22mm ball and flared 10mm neck from make_mount.py goes on top.

Usage: python3 make_bum_ball.py path/to/BUM_...stl
"""
import os, sys
import numpy as np
import manifold3d as m3d
import trimesh

BALL_D, NECK_D, NECK_LEN = 22.0, 10.0, 15.0
WEDGE_L = 78.0   # wedge length end to end; original 79.0 was too tight in PLA test
BASE_FILLET, BALL_FILLET = 5.0, 1.5

src = trimesh.load(sys.argv[1]); v = src.vertices


def hull(mask):
    h = trimesh.Trimesh(vertices=v[mask]).convex_hull
    return m3d.Manifold(m3d.Mesh(vert_properties=np.asarray(h.vertices, np.float32),
                                 tri_verts=np.asarray(h.faces, np.uint32)))


y = v[:, 1]
top_y = y.min()                                    # outer face of the bezel


def hull_pts(p):
    h = trimesh.Trimesh(vertices=p).convex_hull
    return m3d.Manifold(m3d.Mesh(vert_properties=np.asarray(h.vertices, np.float32),
                                 tri_verts=np.asarray(h.faces, np.uint32)))


def section_hull(sel, edge_lo, edge_hi, extend_to):
    # hull of one section, with its edge outline copied to extend_to so it overlaps the flange
    p = v[sel]
    edge = p[(p[:, 1] >= edge_lo) & (p[:, 1] <= edge_hi)].copy()
    edge[:, 1] = extend_to
    return hull_pts(np.vstack([p, edge]))


# flange is y 20.1..22.1; keep bezel and wedge hulls clear of its wide outline
bezel = section_hull(y <= 19.9, 19.0, 19.9, 20.6)
flange = hull((y >= 20.0) & (y <= 22.15))
wedge = section_hull(y >= 22.25, 22.25, 23.0, 21.6)
wb = wedge.bounding_box()
wx0, wx1 = wb[0], wb[3]
wcx = (wx0 + wx1) / 2
wedge = wedge.translate([-wcx, 0, 0]).scale([WEDGE_L / (wx1 - wx0), 1, 1]).translate([wcx, 0, 0])
body = bezel + flange + wedge

# ball stud on the bezel face, centered on the bezel outline
bv = v[y <= 19.9]
cx, cz = (bv[:, 0].min() + bv[:, 0].max()) / 2, (bv[:, 2].min() + bv[:, 2].max()) / 2
r, rn = BALL_D / 2, NECK_D / 2
ball_cz = NECK_LEN + r
pts = [(0, -1.0), (rn + BASE_FILLET, -1.0)]
for i in range(25):
    a = np.pi / 2 * i / 24
    pts.append((rn + BASE_FILLET - BASE_FILLET * np.sin(a), BASE_FILLET - BASE_FILLET * np.cos(a)))
z_join = ball_cz - np.sqrt(r * r - rn * rn)
rc = rn + BALL_FILLET
z_collar = ball_cz - np.sqrt(r * r - rc * rc) + 0.3
pts += [(rn, z_join - 2 * BALL_FILLET), (rc, z_collar), (0, z_collar)]
stud = m3d.Manifold.revolve(m3d.CrossSection([[(float(a), float(b)) for a, b in pts]]), 128)
stud += m3d.Manifold.sphere(r, circular_segments=128).translate([0, 0, ball_cz])
# stud is built along +Z; point it out of the bezel face (-Y)
stud = stud.rotate([90, 0, 0]).translate([cx, top_y, cz])
part = body + stud

# reorient for printing/viewing: pocket side down, ball up, sitting on z = 0
mesh = part.to_mesh()
out = trimesh.Trimesh(np.array(mesh.vert_properties)[:, :3], np.array(mesh.tri_verts))
out.apply_transform(trimesh.transformations.rotation_matrix(-np.pi / 2, [1, 0, 0]))
out.apply_translation(-out.bounds[0])
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "bum_ball_mount.stl")
out.export(path)
print("watertight:", out.is_watertight, "size mm:", out.extents.round(2),
      "volume cm3:", round(out.volume / 1000, 1))
