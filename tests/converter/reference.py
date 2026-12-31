"""Независимый эталон для JS-интерфейса."""
import json, random
rng = random.Random(31029)
bases = {2:'b', 8:'o', 10:'d', 16:'X'}
rows = []
def add(n, a, b):
    source = format(n, bases[a])
    rows.append([str(a), str(b), source, format(int(source,a), bases[b])])
for a in bases:
    for b in bases:
        for n in [0,1,2,8,10,15,16,26,63,64,170,255,256,1024,4095,65535,
                  3735928559,-10,-255,2**53+1,2**31-1,-2**31,2**32-1,
                  2**63-1,-2**63,2**64-1]:
            add(n,a,b)
        for length in (128,256,512,1024):
            add(a**length-1,a,b)
        for _ in range(32):
            add(rng.getrandbits(rng.randint(1,1024))*rng.choice([-1,1]),a,b)
print(json.dumps(rows))
