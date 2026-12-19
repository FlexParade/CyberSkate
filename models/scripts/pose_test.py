"""pose_test.py - skinning smoke test: poses skinned GLBs (LBS with spec bones) and renders PNG. Usage: pose_test.py out.png a.glb ..."""
import sys, json, struct, numpy as np
sys.path.insert(0,'/workspace/CyberSkate/models/scripts')
import preview, rig_spec, validate_models as v
def posed(path, rots):
    e=[]; doc,binc,_=v.parse(path,e)
    nodes=doc['nodes']; G0,parent=v.node_mats(doc)
    loc=[]
    for i,n in enumerate(nodes):
        M=np.eye(4); M[:3,:3]=rig_spec.qmat(n.get('rotation',[0,0,0,1])); M[:3,3]=n.get('translation',[0,0,0])
        if n['name'] in rots:
            ax,a=rots[n['name']]; R=np.eye(4); R[:3,:3]=rig_spec.qmat(list(np.array(ax)*np.sin(a/2))+[np.cos(a/2)]); M=M@R
        loc.append(M)
    G={}
    def g(i):
        if i not in G: G[i]=(g(parent[i]) if i in parent else np.eye(4))@loc[i]
        return G[i]
    skin=doc['skins'][0]; ibm=v.acc(doc,binc,skin['inverseBindMatrices'],e).reshape(-1,4,4).transpose(0,2,1)
    Ms=np.array([g(j)@ibm[k] for k,j in enumerate(skin['joints'])])
    tris=[];cols=[]
    for n in nodes:
        if 'skin' not in n: continue
        for p in doc['meshes'][n['mesh']]['primitives']:
            a=p['attributes']; P=v.acc(doc,binc,a['POSITION'],e).astype(float); J=v.acc(doc,binc,a['JOINTS_0'],e).astype(int); W=v.acc(doc,binc,a['WEIGHTS_0'],e).astype(float)
            Ph=np.c_[P,np.ones(len(P))]; out=np.zeros((len(P),3))
            for k in range(4): out+=W[:,k:k+1]*np.einsum('vij,vj->vi',Ms[J[:,k]],Ph)[:,:3]
            I=v.acc(doc,binc,p['indices'],e).reshape(-1,3); mat=doc['materials'][p['material']]
            c=np.array(mat['pbrMetallicRoughness']['baseColorFactor'][:3]); em=np.array(mat.get('emissiveFactor',[0,0,0]))
            tris.append(out[I]); cols.append(np.tile(np.r_[c,em],(len(I),1)))
    return np.vstack(tris),np.vstack(cols)
pose={'armL':((0,0,1),0.9),'forearmL':((1,0,0),-1.3),'armR':((1,0,0),-1.2),'forearmR':((1,0,0),-1.0),'thighL':((1,0,0),-0.9),'shinL':((1,0,0),1.3),'chest':((0,1,0),0.4),'head':((0,1,0),-0.4),'hairTail01':((1,0,0),0.6),'coatBackL01':((1,0,0),0.5)}
rows=[]
for f in sys.argv[2:]:
    T,C=posed(f,pose); rows.append(np.concatenate([preview.render(T,C,vw,240,320) for vw in ('front','three','side')],1))
preview.png(sys.argv[1],np.concatenate(rows,0))
