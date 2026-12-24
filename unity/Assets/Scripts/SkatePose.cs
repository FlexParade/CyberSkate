using System.Collections.Generic;
using System.IO;
using UnityEngine;

// Real Unity animation clips, built from the skeleton after the rider loads.
// Core bones rest at identity with children down the local Y axis, so X is the bend.
public class SkatePose : MonoBehaviour
{
    struct Bone
    {
        public string path;
        public Quaternion rest;
        public Transform bone;
    }

    readonly Dictionary<string, Bone> bones = new Dictionary<string, Bone>();
    readonly List<Transform> wheels = new List<Transform>();
    Animation anim;
    string playing = "";
    public bool ready;
    float mixamoTime;
    static Dictionary<string, MixClip> mixamo;

    public void Bind(Transform rig, Color wheelColor)
    {
        bones.Clear();
        playing = "";
        ClearWheels();
        if (anim != null) DestroyImmediate(anim);
        anim = gameObject.AddComponent<Animation>();
        anim.playAutomatically = false;
        anim.cullingType = AnimationCullingType.AlwaysAnimate;

        foreach (var t in rig.GetComponentsInChildren<Transform>(true))
        {
            if (bones.ContainsKey(t.name)) continue;
            bones[t.name] = new Bone { path = PathOf(t), rest = t.localRotation, bone = t };
        }
        Alias("chest", "Spine2");
        Alias("hips", "Hips");
        Alias("head", "Head");
        Alias("thighL", "LeftUpLeg");
        Alias("shinL", "LeftLeg");
        Alias("thighR", "RightUpLeg");
        Alias("shinR", "RightLeg");
        Alias("armL", "LeftArm");
        Alias("forearmL", "LeftForeArm");
        Alias("armR", "RightArm");
        Alias("forearmR", "RightForeArm");
        foreach (var driver in rig.GetComponentsInChildren<Animator>(true))
            driver.enabled = false;
        foreach (var driver in rig.GetComponentsInChildren<Animation>(true))
            driver.enabled = false;
        ready = bones.ContainsKey("chest") && bones.ContainsKey("thighL") && bones.ContainsKey("shinL");
        if (!ready) return;
        AddWheels(wheelColor);
        LoadMixamo();

        Add(Loop("Idle", 1.6f, (u, p) =>
        {
            float b = Mathf.Sin(u * Mathf.PI * 2f);
            p("chest", 8f, 0f, 0f);
            p("hips", 0f, b * 6f, 0f);
            p("thighL", 10f, 0f, 4f);
            p("thighR", 8f, 0f, -4f);
            p("shinL", 18f, 0f, 0f);
            p("shinR", 16f, 0f, 0f);
            p("armL", 12f + b * 6f, 0f, 0f);
            p("armR", 10f - b * 6f, 0f, 0f);
        }));
        Add(Loop("Stride", 0.62f, (u, p) =>
        {
            float s = Mathf.Sin(u * Mathf.PI * 2f);
            p("chest", 40f, s * 6f, 0f);
            p("hips", 14f, 0f, s * 8f);
            p("head", -12f, 0f, 0f);
            p("thighL", s * 42f, 0f, 6f);
            p("thighR", -s * 42f, 0f, -6f);
            p("shinL", 50f + Mathf.Max(-s, 0f) * 45f, 0f, 0f);
            p("shinR", 50f + Mathf.Max(s, 0f) * 45f, 0f, 0f);
            p("armL", -s * 68f, 0f, 0f);
            p("armR", s * 68f, 0f, 0f);
            p("forearmL", 30f, 0f, 0f);
            p("forearmR", 30f, 0f, 0f);
            Coat(p, -18f);
        }));
        Add(Loop("Boost", 0.4f, (u, p) =>
        {
            float b = Mathf.Sin(u * Mathf.PI * 2f) * 3f;
            p("chest", 72f, 0f, 0f);
            p("hips", 22f, 0f, 0f);
            p("head", -8f, 0f, 0f);
            p("thighL", 28f, 0f, 8f);
            p("thighR", 24f, 0f, -8f);
            p("shinL", 70f + b, 0f, 0f);
            p("shinR", 66f - b, 0f, 0f);
            p("armL", -55f, 0f, 0f);
            p("armR", -55f, 0f, 0f);
            Coat(p, -28f);
        }));
        Add(Loop("Brake", 0.5f, (u, p) =>
        {
            p("chest", -18f, 0f, 0f);
            p("hips", -8f, 0f, 0f);
            p("thighL", 10f, 0f, 8f);
            p("thighR", 36f, 0f, -10f);
            p("shinL", 20f, 0f, 0f);
            p("shinR", 80f, 0f, 0f);
            p("armL", 40f, 0f, 20f);
            p("armR", 40f, 0f, -20f);
        }));
        Add(Loop("Air", 0.8f, (u, p) =>
        {
            float b = Mathf.Sin(u * Mathf.PI * 2f) * 4f;
            p("chest", 18f, 0f, 0f);
            p("thighL", 32f, 0f, 6f);
            p("thighR", 22f + b, 0f, -6f);
            p("shinL", 48f, 0f, 0f);
            p("shinR", 30f, 0f, 0f);
            p("armL", -20f, 0f, 10f);
            p("armR", -12f, 0f, -10f);
        }));
        Add(Hold("Land", (p) =>
        {
            p("chest", 24f, 0f, 0f);
            p("hips", 10f, 0f, 0f);
            p("thighL", 48f, 0f, 6f);
            p("thighR", 48f, 0f, -6f);
            p("shinL", 90f, 0f, 0f);
            p("shinR", 90f, 0f, 0f);
            p("armL", 30f, 0f, 0f);
            p("armR", 30f, 0f, 0f);
        }));
        Add(Hold("Mute", (p) =>
        {
            p("chest", 20f, 8f, 6f);
            p("thighL", 70f, 0f, -8f);
            p("shinL", 100f, 0f, 0f);
            p("thighR", 16f, 0f, 8f);
            p("shinR", 18f, 0f, 0f);
            p("armR", 55f, 0f, -10f);
            p("armL", -25f, 0f, 16f);
            p("forearmR", 40f, 0f, 0f);
        }));
        Add(Hold("Rocket", (p) =>
        {
            p("chest", 16f, 0f, 0f);
            p("thighL", 75f, 0f, -10f);
            p("thighR", 75f, 0f, 10f);
            p("shinL", 110f, 0f, 0f);
            p("shinR", 110f, 0f, 0f);
            p("armL", 60f, 0f, 8f);
            p("armR", 60f, 0f, -8f);
            p("forearmL", 35f, 0f, 0f);
            p("forearmR", 35f, 0f, 0f);
        }));
        Add(Hold("Method", (p) =>
        {
            p("chest", -22f, 0f, 8f);
            p("hips", -10f, 0f, 0f);
            p("thighR", 24f, 0f, 14f);
            p("shinR", 70f, 0f, 0f);
            p("thighL", 20f, 0f, -8f);
            p("shinL", 24f, 0f, 0f);
            p("armR", -35f, 0f, -16f);
            p("armL", 12f, 0f, 20f);
        }));
        Add(Hold("Karate", (p) =>
        {
            p("chest", 8f, 10f, 0f);
            p("thighL", 88f, 0f, -8f);
            p("shinL", 8f, 0f, 0f);
            p("thighR", -8f, 0f, 8f);
            p("shinR", 14f, 0f, 0f);
            p("armL", 24f, 0f, 16f);
            p("armR", -10f, 0f, -12f);
        }));
        Add(Hold("Fish", (p) =>
        {
            p("chest", 64f, 0f, 0f);
            p("thighL", -10f, 0f, 0f);
            p("thighR", -6f, 0f, 0f);
            p("shinL", 8f, 0f, 0f);
            p("shinR", 8f, 0f, 0f);
            p("armL", 80f, 0f, 0f);
            p("armR", 80f, 0f, 0f);
        }));
        Add(Hold("Tuck", (p) =>
        {
            p("chest", 22f, 0f, 0f);
            p("thighL", 40f, 0f, -8f);
            p("thighR", 34f, 0f, 8f);
            p("shinL", 60f, 0f, 0f);
            p("shinR", 52f, 0f, 0f);
            p("armL", 16f, 0f, 10f);
            p("armR", 16f, 0f, -10f);
        }));
        Add(Hold("Flip", (p) =>
        {
            p("chest", 36f, 0f, 0f);
            p("thighL", 68f, 0f, -8f);
            p("thighR", 68f, 0f, 8f);
            p("shinL", 100f, 0f, 0f);
            p("shinR", 100f, 0f, 0f);
            p("armL", 28f, 0f, 0f);
            p("armR", 28f, 0f, 0f);
        }));

        anim.Play("Idle");
        playing = "Idle";
    }

    public string Playing => playing;

    void LateUpdate()
    {
        if (!ready || playing == "") return;
        if ((playing == "Stride" || playing == "Boost") && mixamo != null)
        {
            ApplyMixamo(playing == "Boost" ? "run" : "walk", mixamoTime);
            Coat(Bend, playing == "Boost" ? -16f : -8f);
            return;
        }
        float u = Mathf.Repeat(Time.time, 1f);
        if (playing == "Stride") u = Mathf.Repeat(Time.time / 0.62f, 1f);
        else if (playing == "Boost") u = Mathf.Repeat(Time.time / 0.4f, 1f);
        else if (playing == "Idle") u = Mathf.Repeat(Time.time / 1.6f, 1f);
        Pose(playing, u);
    }

    void Pose(string state, float u)
    {
        foreach (var kv in bones)
            kv.Value.bone.localRotation = kv.Value.rest;
        System.Action<string, float, float, float> p = Bend;
        float s = Mathf.Sin(u * Mathf.PI * 2f);
        if (state == "Stride")
        {
            p("chest", 40f, s * 6f, 0f);
            p("hips", 14f, 0f, s * 8f);
            p("head", -12f, 0f, 0f);
            p("thighL", s * 42f, 0f, 6f);
            p("thighR", -s * 42f, 0f, -6f);
            p("shinL", 50f + Mathf.Max(-s, 0f) * 45f, 0f, 0f);
            p("shinR", 50f + Mathf.Max(s, 0f) * 45f, 0f, 0f);
            p("armL", -s * 68f, 0f, 0f);
            p("armR", s * 68f, 0f, 0f);
            p("forearmL", 30f, 0f, 0f);
            p("forearmR", 30f, 0f, 0f);
            Coat(p, -18f);
        }
        else if (state == "Boost")
        {
            p("chest", 72f, 0f, 0f);
            p("hips", 22f, 0f, 0f);
            p("thighL", 28f, 0f, 8f);
            p("thighR", 24f, 0f, -8f);
            p("shinL", 70f, 0f, 0f);
            p("shinR", 66f, 0f, 0f);
            p("armL", -55f, 0f, 0f);
            p("armR", -55f, 0f, 0f);
            Coat(p, -28f);
        }
        else if (state == "Brake")
        {
            p("chest", -18f, 0f, 0f);
            p("thighL", 10f, 0f, 8f);
            p("thighR", 36f, 0f, -10f);
            p("shinL", 20f, 0f, 0f);
            p("shinR", 80f, 0f, 0f);
            p("armL", 40f, 0f, 20f);
            p("armR", 40f, 0f, -20f);
        }
        else if (state == "Air")
        {
            p("chest", 18f, 0f, 0f);
            p("thighL", 32f, 0f, 6f);
            p("thighR", 22f, 0f, -6f);
            p("shinL", 48f, 0f, 0f);
            p("shinR", 30f, 0f, 0f);
            p("armL", -20f, 0f, 10f);
            p("armR", -12f, 0f, -10f);
        }
        else if (state == "Land" || state == "Flip")
        {
            p("chest", 36f, 0f, 0f);
            p("thighL", 60f, 0f, -8f);
            p("thighR", 60f, 0f, 8f);
            p("shinL", 100f, 0f, 0f);
            p("shinR", 100f, 0f, 0f);
            p("armL", 28f, 0f, 0f);
            p("armR", 28f, 0f, 0f);
        }
        else if (state == "Rocket")
        {
            p("chest", 22f, 0f, 0f);
            p("thighL", 95f, 0f, -18f);
            p("thighR", 95f, 0f, 18f);
            p("shinL", 130f, 0f, 0f);
            p("shinR", 130f, 0f, 0f);
            p("armL", 110f, 0f, 14f);
            p("armR", 110f, 0f, -14f);
            p("forearmL", 40f, 0f, 0f);
            p("forearmR", 40f, 0f, 0f);
        }
        else if (state == "Method")
        {
            p("chest", -35f, 0f, 14f);
            p("hips", -12f, 0f, 0f);
            p("thighR", 30f, 0f, 18f);
            p("shinR", 80f, 0f, 0f);
            p("thighL", 18f, 0f, -10f);
            p("armR", -70f, 0f, -28f);
            p("armL", 20f, 0f, 24f);
        }
        else if (state == "Karate")
        {
            p("chest", 8f, 10f, 0f);
            p("thighL", 88f, 0f, -8f);
            p("shinL", 8f, 0f, 0f);
            p("armL", 24f, 0f, 16f);
        }
        else if (state == "Fish")
        {
            p("chest", 64f, 0f, 0f);
            p("armL", 80f, 0f, 0f);
            p("armR", 80f, 0f, 0f);
        }
        else if (state == "Mute")
        {
            p("chest", 28f, 10f, 8f);
            p("thighL", 88f, 0f, -16f);
            p("shinL", 120f, 0f, 0f);
            p("thighR", 12f, 0f, 8f);
            p("armR", 100f, 0f, -18f);
            p("forearmR", 30f, 0f, 0f);
            p("armL", -40f, 0f, 20f);
        }
        else if (state == "Tuck")
        {
            p("chest", 22f, 0f, 0f);
            p("thighL", 40f, 0f, -8f);
            p("thighR", 34f, 0f, 8f);
            p("shinL", 60f, 0f, 0f);
            p("shinR", 52f, 0f, 0f);
        }
        else
        {
            // Fixed T-pose while standing. Arms out, no breathing, no finger curl.
            p("armL", -90f, 0f, 0f);
            p("armR", 90f, 0f, 0f);
        }
    }

    void Bend(string name, float x, float y, float z)
    {
        if (!bones.TryGetValue(name, out var bone) || bone.bone == null) return;
        bone.bone.localRotation = bone.rest * Quaternion.Euler(x, y, z);
    }

    public void Play(string state)
    {
        if (!ready || state == playing) return;
        if (state != "Stride" && state != "Boost") mixamoTime = 0f;
        playing = state;
        if (anim != null && anim.GetClip(state) != null)
            anim.CrossFade(state, 0.12f);
    }

    public void Advance(float dt, float speed, bool boost, bool reversed = false)
    {
        float rate = Mathf.Clamp(speed / (boost ? 7f : 4.2f), 0.75f, 1.8f);
        mixamoTime += dt * rate * (reversed ? -1f : 1f);
    }

    public void SpinWheels(float speed, float dt)
    {
        if (speed < 0.3f) return;
        float roll = speed / 0.034f * dt * Mathf.Rad2Deg;
        for (int i = 0; i < wheels.Count; i++)
            if (wheels[i] != null) wheels[i].Rotate(roll, 0f, 0f, Space.Self);
    }

    public static string TrickClip(string trick)
    {
        string k = trick.ToUpper();
        if (k.Contains("ROCKET")) return "Rocket";
        if (k.Contains("METHOD")) return "Method";
        if (k.Contains("KARATE") || k.Contains("JUDO")) return "Karate";
        if (k.Contains("FLYING")) return "Fish";
        if (k.Contains("MUTE") || k.Contains("STALE") || k.Contains("LK")) return "Mute";
        if (k.Contains("BACK") || k == "BIO" || k == "FRONTFLIP") return "Flip";
        return "Tuck";
    }

    void Add(AnimationClip clip)
    {
        anim.AddClip(clip, clip.name);
    }

    AnimationClip Loop(string name, float length, System.Action<float, System.Action<string, float, float, float>> sample)
    {
        var clip = Build(name, length, 16, (i, frames, put) => sample((float)i / frames, put));
        clip.wrapMode = WrapMode.Loop;
        return clip;
    }

    AnimationClip Hold(string name, System.Action<System.Action<string, float, float, float>> sample)
    {
        var clip = Build(name, 0.4f, 2, (i, frames, put) => sample(put));
        clip.wrapMode = WrapMode.Loop;
        return clip;
    }

    AnimationClip Build(string name, float length, int frames, System.Action<int, int, System.Action<string, float, float, float>> sample)
    {
        var clip = new AnimationClip();
        clip.legacy = true;
        clip.name = name;
        clip.frameRate = 30f;
        var curves = new Dictionary<string, Pack>();
        var prev = new Dictionary<string, Quaternion>();
        for (int i = 0; i <= frames; i++)
        {
            float time = length * i / Mathf.Max(frames, 1);
            sample(i, frames, (bone, x, y, z) =>
            {
                if (!bones.ContainsKey(bone)) return;
                var q = bones[bone].rest * Quaternion.Euler(x, y, z);
                if (prev.TryGetValue(bone, out var old) && Quaternion.Dot(old, q) < 0f)
                    q = new Quaternion(-q.x, -q.y, -q.z, -q.w);
                prev[bone] = q;
                if (!curves.TryGetValue(bones[bone].path, out var pack))
                {
                    pack = new Pack();
                    curves[bones[bone].path] = pack;
                }
                pack.Add(time, q);
            });
        }
        foreach (var kv in curves)
        {
            string[] part = { "localRotation.x", "localRotation.y", "localRotation.z", "localRotation.w" };
            for (int c = 0; c < 4; c++)
                clip.SetCurve(kv.Key, typeof(Transform), part[c], kv.Value.curves[c]);
        }
        clip.EnsureQuaternionContinuity();
        return clip;
    }

    class Pack
    {
        public AnimationCurve[] curves = {
            new AnimationCurve(), new AnimationCurve(), new AnimationCurve(), new AnimationCurve()
        };
        public void Add(float t, Quaternion q)
        {
            curves[0].AddKey(t, q.x);
            curves[1].AddKey(t, q.y);
            curves[2].AddKey(t, q.z);
            curves[3].AddKey(t, q.w);
        }
    }

    void Alias(string poseName, string boneName)
    {
        if (bones.ContainsKey(boneName)) bones[poseName] = bones[boneName];
    }

    string PathOf(Transform t)
    {
        var parts = new List<string>();
        while (t != null && t != transform)
        {
            parts.Add(t.name);
            t = t.parent;
        }
        parts.Reverse();
        return string.Join("/", parts);
    }

    static void Coat(System.Action<string, float, float, float> p, float deg)
    {
        string[] names = {
            "coatBackL01", "coatBackL02", "coatBackL03", "coatBackL04",
            "coatBackR01", "coatBackR02", "coatBackR03", "coatBackR04",
            "coatFrontL01", "coatFrontL02", "coatFrontL03",
            "coatFrontR01", "coatFrontR02", "coatFrontR03"
        };
        for (int i = 0; i < names.Length; i++)
            p(names[i], deg * (1f + (i % 4) * 0.25f), 0f, 0f);
    }

    void ClearWheels()
    {
        for (int i = 0; i < wheels.Count; i++)
            if (wheels[i] != null) Destroy(wheels[i].gameObject);
        wheels.Clear();
    }

    void AddWheels(Color color)
    {
        string[] feet = { "LeftFoot", "RightFoot" };
        var spots = new[] { new Vector3(0f, -0.055f, 0.042f), new Vector3(0f, 0.018f, 0.042f) };
        for (int f = 0; f < feet.Length; f++)
        {
            if (!bones.TryGetValue(feet[f], out var foot) || foot.bone == null) continue;
            for (int s = 0; s < spots.Length; s++)
            {
                var go = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                go.name = "Wheel";
                Destroy(go.GetComponent<Collider>());
                go.transform.SetParent(foot.bone, false);
                go.transform.localPosition = spots[s];
                go.transform.localRotation = Quaternion.Euler(0f, 0f, -90f);
                go.transform.localScale = new Vector3(0.068f, 0.01f, 0.068f);
                var r = go.GetComponent<Renderer>();
                var shader = Shader.Find("Standard") ?? Shader.Find("Diffuse");
                r.material = new Material(shader);
                r.material.color = new Color(0.07f, 0.07f, 0.09f);
                if (r.material.HasProperty("_EmissionColor"))
                {
                    r.material.EnableKeyword("_EMISSION");
                    r.material.SetColor("_EmissionColor", color * 0.8f);
                }
                wheels.Add(go.transform);
            }
        }
    }

    static void LoadMixamo()
    {
        if (mixamo != null) return;
        mixamo = new Dictionary<string, MixClip>();
        string path = Path.Combine(Application.streamingAssetsPath, "animations", "mixamo_locomotion.bin");
        if (!File.Exists(path)) return;
        using (var reader = new BinaryReader(File.OpenRead(path)))
        {
            if (new string(reader.ReadChars(4)) != "MXMO") return;
            reader.ReadUInt16();
            int clips = reader.ReadUInt16();
            for (int c = 0; c < clips; c++)
            {
                string name = System.Text.Encoding.UTF8.GetString(reader.ReadBytes(reader.ReadByte()));
                var clip = new MixClip();
                clip.fps = reader.ReadSingle();
                int frames = reader.ReadUInt16();
                int boneCount = reader.ReadUInt16();
                clip.names = new string[boneCount];
                for (int b = 0; b < boneCount; b++)
                    clip.names[b] = System.Text.Encoding.UTF8.GetString(reader.ReadBytes(reader.ReadByte()));
                clip.frames = new Quaternion[frames][];
                for (int f = 0; f < frames; f++)
                {
                    clip.frames[f] = new Quaternion[boneCount];
                    for (int b = 0; b < boneCount; b++)
                        clip.frames[f][b] = new Quaternion(reader.ReadSingle(), reader.ReadSingle(), reader.ReadSingle(), reader.ReadSingle());
                }
                mixamo[name] = clip;
            }
        }
    }

    void ApplyMixamo(string clipName, float time)
    {
        if (mixamo == null || !mixamo.TryGetValue(clipName, out var clip) || clip.frames.Length == 0) return;
        foreach (var kv in bones)
            kv.Value.bone.localRotation = kv.Value.rest;
        float x = Mathf.Repeat(time * clip.fps, clip.frames.Length);
        int i0 = Mathf.FloorToInt(x) % clip.frames.Length;
        int i1 = (i0 + 1) % clip.frames.Length;
        float u = x - Mathf.Floor(x);
        var a = clip.frames[i0];
        var b = clip.frames[i1];
        for (int i = 0; i < clip.names.Length; i++)
        {
            if (!bones.TryGetValue(clip.names[i], out var bone) || bone.bone == null) continue;
            var q0 = a[i];
            var q1 = b[i];
            if (Quaternion.Dot(q0, q1) < 0f) q1 = new Quaternion(-q1.x, -q1.y, -q1.z, -q1.w);
            bone.bone.localRotation = Quaternion.Slerp(q0, q1, u);
        }
    }

    class MixClip
    {
        public float fps;
        public string[] names;
        public Quaternion[][] frames;
    }
}
