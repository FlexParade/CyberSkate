using System.Collections.Generic;
using UnityEngine;

// Drives the imported skeleton in LateUpdate so the mesh actually bends.
// Hinge axes come from each bone's child, not a guessed Euler.
public class SkatePose : MonoBehaviour
{
    struct Bend
    {
        public Transform bone;
        public Quaternion rest;
        public Vector3 hinge;
    }

    readonly Dictionary<string, Bend> bones = new Dictionary<string, Bend>();
    readonly Dictionary<string, float> angles = new Dictionary<string, float>();
    float drop;
    Vector3 hipsRest;

    public bool ready;

    public void Bind(Transform rig, Transform body)
    {
        bones.Clear();
        var all = rig.GetComponentsInChildren<Transform>(true);
        var byName = new Dictionary<string, Transform>();
        foreach (var t in all)
        {
            if (!byName.ContainsKey(t.name)) byName[t.name] = t;
        }
        foreach (var kv in byName)
        {
            var t = kv.Value;
            Transform child = null;
            for (int i = 0; i < t.childCount; i++)
            {
                var c = t.GetChild(i);
                if (c.name.StartsWith("coat") || c.name.StartsWith("hair")) continue;
                child = c;
                break;
            }
            Vector3 dir = child != null ? child.localPosition : Vector3.down;
            if (dir.sqrMagnitude < 1e-6f) dir = Vector3.down;
            Vector3 fwd = t.parent != null
                ? t.parent.InverseTransformDirection(body.forward)
                : Vector3.forward;
            Vector3 axis = Vector3.Cross(dir.normalized, fwd);
            if (axis.sqrMagnitude < 1e-4f) axis = Vector3.Cross(dir.normalized, Vector3.up);
            bones[kv.Key] = new Bend
            {
                bone = t,
                rest = t.localRotation,
                hinge = axis.normalized
            };
        }
        if (bones.ContainsKey("hips")) hipsRest = bones["hips"].bone.localPosition;
        ready = bones.ContainsKey("chest") && bones.ContainsKey("thighL");
    }

    public void Clear()
    {
        angles.Clear();
        drop = 0f;
    }

    public void Set(string bone, float degrees)
    {
        angles[bone] = degrees;
    }

    public void Drop(float meters)
    {
        drop = meters;
    }

    void LateUpdate()
    {
        if (!ready) return;
        foreach (var kv in bones)
        {
            float deg = 0f;
            angles.TryGetValue(kv.Key, out deg);
            var b = kv.Value;
            b.bone.localRotation = b.rest * Quaternion.AngleAxis(deg, b.hinge);
        }
        if (bones.ContainsKey("hips"))
        {
            var h = bones["hips"].bone;
            var p = hipsRest;
            p.y += drop;
            h.localPosition = p;
        }
    }
}
