"""Fine-tune the final policy projection of AlphaGomoku 5.9.3 (CARO5).
Usage: python fit_policy.py original-caro5.bin policy-delta.json
Requires NumPy. Positions and split are deterministic; the backbone stays frozen.
"""
import os
os.environ["OPENBLAS_NUM_THREADS"] = "1"
import hashlib
import json
from pathlib import Path
import sys
import numpy as np

def backbone(data):
    header, end = json.JSONDecoder().raw_decode(data.decode("latin1"))
    nodes = header["model"]["nodes"]
    assert header["architecture"] == "ConvNextPVQMraw" and header["config"]["rules"] == "CARO5"
    def param(layer, key):
        spec = layer[key]["param"]
        count = int(np.prod(spec["shape"]))
        return np.frombuffer(data, "<f4", count, end + 1 + spec["binary_offset"]).reshape(spec["shape"])
    def forward(x):
        values = [x]
        for node in nodes[1:59]:
            layer = node["layer"]
            inputs = [values[i] for i in node["input_nodes"]]
            a = inputs[0]
            kind = layer["name"]
            if kind in ("Conv2D", "DepthwiseConv2D", "Dense"):
                w = param(layer, "weights")
                if kind == "Dense":
                    y = a @ w.T
                elif kind == "Conv2D" and w.shape[1] == 1:
                    y = a @ w[:, 0, 0].T
                else:
                    k = w.shape[1]
                    padded = np.pad(a, ((0,0),(k//2,k//2),(k//2,k//2),(0,0)))
                    y = sum((padded[:,r:r+15,c:c+15] * w[r,c] if kind == "DepthwiseConv2D"
                             else padded[:,r:r+15,c:c+15] @ w[:,r,c].T)
                            for r in range(k) for c in range(k))
                if layer.get("use_bias", True):
                    y = y + param(layer, "bias")
                if len(inputs) == 2:
                    y += inputs[1]
            elif kind == "GlobalAveragePooling":
                y = a.mean(axis=(1,2))
            elif kind == "ChannelScaling":
                y = a * inputs[1][:,None,None,:]
            else:
                raise ValueError(kind)
            activation = layer["nonlinearity"]
            if activation == "relu":
                y = np.maximum(y, 0)
            elif activation == "sigmoid":
                y = 1 / (1 + np.exp(-np.clip(y,-60,60)))
            else:
                assert activation == "linear"
            values.append(y)
        return values[-1].reshape(-1,225,128)
    return forward, param(nodes[59]["layer"], "weights").reshape(128)

def positions(seed, count):
    rng = np.random.default_rng(seed)
    axes = np.array([(0,1),(1,0),(1,1),(1,-1)])
    for i in range(count):
        # Two crossing threes create a double four, or block the opponent's fork.
        # Random distractors are isolated from the fork and balanced by colour.
        center = rng.integers(4,11,2)
        board = np.zeros((15,15), dtype=np.int32)
        attack = 1 if i % 2 == 0 else 2
        for axis in axes[rng.choice(4,2,replace=False)]:
            for k in rng.choice([-2,-1,1,2],3,replace=False):
                board[tuple(center+k*axis)] = attack
        side = 1 + int(rng.integers(2))
        target_count = int(rng.integers(8,14))
        for player in (1,2):
            for _ in range(target_count + int(side == 2 and player == 2) - (board==player).sum()):
                while True:
                    p = rng.integers(0,15,2)
                    if max(abs(p-center))>4 and board[tuple(p)]==0:
                        board[tuple(p)] = player
                        break
        mask = board == 0
        features = np.zeros((15,15,8),np.float32)
        features[:,:,0],features[:,:,1],features[:,:,2] = mask,board==1,board==2
        features[:,:,3] = features[:,:,3+side] = 1
        yield features,mask.ravel(),int(center[0]*15+center[1])

def dataset(forward,seed,count):
    rows = list(positions(seed,count))
    x = np.stack([r[0] for r in rows])
    hidden = np.concatenate([forward(x[i:i+4]) for i in range(0,count,4)])
    return hidden,np.stack([r[1] for r in rows]),np.array([r[2] for r in rows])

def loss(data, weights):
    h, legal, target = data
    logits = np.where(legal,h @ weights,-1e9)
    logits -= logits.max(1,keepdims=True)
    p = np.exp(logits)
    p /= p.sum(1,keepdims=True)
    index = np.arange(len(target))
    nll = -np.log(np.maximum(p[index,target],1e-12)).mean()
    hit = int((p.argmax(1)==target).sum())
    p[index,target] -= 1
    return float(nll), hit, np.einsum('bn,bnf->f',p,h)/len(target)

if __name__ == "__main__":
    data = Path(sys.argv[1]).read_bytes()
    forward, base = backbone(data)
    train = dataset(forward,41281,192)
    valid = dataset(forward,90574,96)
    weights = base.copy()
    for _ in range(40):
        _,_,grad = loss(train,weights)
        weights -= 0.01*(grad+0.3*(weights-base))
    before,after = loss(valid,base),loss(valid,weights)
    if after[0]>=before[0] or after[1]<before[1]:
        raise RuntimeError("Validation did not improve")
    print("Held-out fork targets (96), cross entropy and top-1:",before[:2],after[:2])
    artifact = {"sourceSha256":hashlib.sha256(data).hexdigest(),"node":59,"delta":(weights-base).tolist()}
    Path(sys.argv[2]).write_text(json.dumps(artifact,indent=2)+"\n",encoding="utf8")
