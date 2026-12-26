# Champ, inclinaison et roulis lus par GeoCalib (code Apache 2.0, poids CC BY 4.0 : ETH Zurich, cvg/GeoCalib).
# Usage : python lire_geocalib.py photo.jpg  ->  une ligne JSON
import json, math, sys
from geocalib import GeoCalib

model = GeoCalib()
r = model.calibrate(model.load_image(sys.argv[1]))
deg = lambda v: math.degrees(float(v.squeeze()))
print(json.dumps({"champ": deg(r["camera"].vfov), "pitch": deg(r["gravity"].pitch), "roll": deg(r["gravity"].roll)}))
