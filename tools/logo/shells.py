# Exact CAD shells for the logo, with rounded edges. Run with a Python that has build123d.
import os
from build123d import *
# How far each ball is turned, so that its seam does not spoil the rounding.
TURN = {'blue': (1, .4, -.6), 'copper': (1, .9, -.1), 'gold': (.2, 1, .8)}
for name, outer, inner, step, edge in (('blue', 1, .865, 0, .016), ('copper', .85, .63, .02, .013), ('gold', .615, .36, .045, .012)):
    # Turned so that the ball's pole and seam stay clear of the cut edges.
    ball = Plane(origin=(0, 0, 0), x_dir=TURN[name], z_dir=(1, -1, 1))
    s = ball * Sphere(outer) - ball * Sphere(inner) - Pos(2+step, -2-step, 2+step) * Box(4, 4, 4)
    s = s.solids()[0]
    # Round the curved edges. The straight ones, where the cut faces meet, stay crisp.
    rim = [e for e in s.edges() if e.geom_type == GeomType.CIRCLE]
    done = None
    for size in (edge, edge*.8, edge*.6, edge*1.2, edge*.4):
        try: done = fillet(rim, size); break
        except Exception: pass
    else: raise SystemExit(f'Could not round the edges of {name}')
    export_stl(done or s, os.path.join(os.path.dirname(os.path.abspath(__file__)), f'{name}.stl'), tolerance=.0004, angular_tolerance=.05)
