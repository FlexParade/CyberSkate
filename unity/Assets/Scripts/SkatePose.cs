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
    float blendT = 1f;
    readonly Dictionary<string, Quaternion> fromRots = new Dictionary<string, Quaternion>();
    public bool ready;
    public float steer;
    float mixamoTime;
    static Dictionary<string, MixClip> mixamo;

    public void Bind(Transform rig, Color wheelColor)
    {
        if (hipTransform != null) hipTransform.localPosition = hipRest;
        bones.Clear();
        fromRots.Clear();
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
        Alias("footL", "LeftFoot");
        Alias("footR", "RightFoot");
        Alias("armL", "LeftArm");
        Alias("forearmL", "LeftForeArm");
        Alias("armR", "RightArm");
        Alias("forearmR", "RightForeArm");
        Alias("spine", "Spine");
        Alias("spine1", "Spine1");
        Alias("handL", "LeftHand");
        Alias("handR", "RightHand");
        Alias("toeL", "LeftToeBase");
        Alias("toeR", "RightToeBase");
        BindFluidity(rig);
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
        // The Mixamo walk is a run, not a skate. Every state is posed here.
        float dt = Mathf.Max(0f, Time.deltaTime);
        float u = playing == "Idle" ? Mathf.Repeat(Time.time / 1.8f, 1f) : Mathf.Repeat(mixamoTime, 1f);
        UpdateFluidity(dt);
        Pose(playing, u, -carveLean);
        ApplyFluidityPose();
        float dur = TransitionDuration(playing, previousPlaying);
        blendT = Mathf.MoveTowards(blendT, 1f, dt / dur);
        float w = TransitionWeight(blendT, playing, previousPlaying);
        foreach (var kv in bones)
        {
            if (kv.Value.bone == null || IsAttachment(kv.Value.bone.name) || IsCloth(kv.Value.bone.name)) continue;
            if (!fromRots.TryGetValue(kv.Key, out var from)) continue;
            Quaternion target = kv.Value.bone.localRotation;
            if (Quaternion.Dot(from, target) < 0f)
                target = new Quaternion(-target.x, -target.y, -target.z, -target.w);
            kv.Value.bone.localRotation = NormalizeRotation(Quaternion.Slerp(from, target, w));
        }
        ApplyHipFluidity(w);
    }

    void Pose(string state, float u, float lean)
    {
        foreach (var kv in bones)
            if (kv.Value.bone != null && !IsAttachment(kv.Value.bone.name))
                kv.Value.bone.localRotation = kv.Value.rest;
        System.Action<string, float, float, float> p = Bend;
        if (state == "Stride") Push(p, u, lean);
        else if (state == "Cruise") Glide(p, lean);
        else if (state == "Boost") Tuck(p, lean);
        else if (state == "Brake") Torque(p);
        else if (state == "Grind") Grind(p, lean);
        else if (state == "Air") Air(p, lean);
        else if (state == "Land") Land(p);
        else if (state == "Rocket") Rocket(p);
        else if (state == "Method") Method(p);
        else if (state == "Mute") Mute(p);
        else if (state == "Karate") Karate(p);
        else if (state == "Fish") Fish(p);
        else if (state == "Flip") Land(p);
        else if (state == "Tuck") Tuck(p, 0f);
        else if (state == "Shuffle") Shuffle(p);
        else if (state == "Wall") Wall(p, lean);
        else if (state == "Pole") Pole(p);
        else if (state == "Handplant") Hand(p);
        else if (state == "Soul") Soul(p, false);
        else if (state == "AcidSoul") Soul(p, true);
        else if (state == "Makio") Makio(p);
        else if (state == "Mistrial") Mistrial(p);
        else if (state == "Frontslide") Slide(p, false);
        else if (state == "Backslide") Slide(p, true);
        else if (state == "Torque") Torque(p);
        else if (state == "Royal") Royal(p);
        else if (state == "Unity") UnityPose(p);
        else if (state == "AllyOop") Ally(p);
        else if (state == "Safety") Safety(p);
        else if (state == "CrossRocket") CrossRocket(p);
        else if (state == "Bio") Bio(p);
        else if (state == "Stale") Stale(p);
        else if (state == "Shifty") { Stale(p); Fingers(p, 8f); }
        else if (state == "Abstract") Abstract(p);
        else if (state == "LK") Lk(p);
        else if (state == "Corkscrew") Cork(p);
        else Idle(p, u);
    }

    // One skate stays under the chest. The other kicks back and out. Arms counter that kick.
    static void Push(System.Action<string, float, float, float> p, float u, float lean)
    {
        float half = u < 0.5f ? u * 2f : (u - 0.5f) * 2f;
        float side = u < 0.5f ? 1f : -1f;
        float ext = half < 0.42f
            ? Mathf.SmoothStep(0f, 1f, half / 0.42f)
            : Mathf.SmoothStep(1f, 0f, (half - 0.42f) / 0.58f);
        float glideThigh = 20f;
        float glideShin = 78f;
        float pushThigh = Mathf.Lerp(20f, -50f, ext);
        float pushShin = Mathf.Lerp(78f, 22f, ext);
        float outZ = 18f * ext;
        p("hips", 34f, side * 14f * ext, side * 10f * ext + lean * 22f);
        p("chest", 42f, -side * 6f * ext, lean * 24f);
        p("head", -18f, side * 4f * ext, -lean * 10f);
        if (side > 0f)
        {
            p("thighL", glideThigh, 0f, -5f - lean * 8f);
            p("shinL", glideShin, 0f, 0f);
            p("thighR", pushThigh, 0f, outZ);
            p("shinR", pushShin, 0f, 0f);
            p("armL", Mathf.Lerp(8f, -62f, ext), 0f, 16f);
            p("armR", Mathf.Lerp(8f, 28f, ext), 0f, -22f);
        }
        else
        {
            p("thighR", glideThigh, 0f, 5f - lean * 8f);
            p("shinR", glideShin, 0f, 0f);
            p("thighL", pushThigh, 0f, -outZ);
            p("shinL", pushShin, 0f, 0f);
            p("armR", Mathf.Lerp(8f, -62f, ext), 0f, -16f);
            p("armL", Mathf.Lerp(8f, 28f, ext), 0f, 22f);
        }
        p("forearmL", 24f, 0f, 0f);
        p("forearmR", 24f, 0f, 0f);
        p("footL", 8f, 0f, 0f);
        p("footR", 8f, 0f, 0f);
        Coat(p, -8f - 14f * ext);
        Fingers(p, 14f);
    }

    static void Glide(System.Action<string, float, float, float> p, float lean)
    {
        p("hips", 30f, 3f, lean * 26f);
        p("chest", 24f, -2f, lean * 18f);
        p("head", -14f, 0f, -lean * 8f);
        p("thighL", 24f, 0f, -6f);
        p("shinL", 62f, 0f, 0f);
        p("thighR", 16f, 0f, 6f);
        p("shinR", 54f, 0f, 0f);
        p("armL", -28f, 0f, 14f - Mathf.Max(lean, 0f) * 16f);
        p("armR", -22f, 0f, -14f - Mathf.Min(lean, 0f) * 16f);
        p("forearmL", 18f, 0f, 0f);
        p("forearmR", 16f, 0f, 0f);
        Coat(p, -12f);
        Fingers(p, 10f);
    }

    static void Tuck(System.Action<string, float, float, float> p, float lean)
    {
        p("hips", 50f, 0f, lean * 20f);
        p("chest", 12f, 0f, lean * 6f);
        p("head", -22f, 0f, 0f);
        p("thighL", 58f, 0f, -4f);
        p("shinL", 100f, 0f, 0f);
        p("thighR", 54f, 0f, 4f);
        p("shinR", 96f, 0f, 0f);
        p("armL", -78f, 0f, 6f);
        p("armR", -78f, 0f, -6f);
        p("forearmL", 8f, 0f, 0f);
        p("forearmR", 8f, 0f, 0f);
        Coat(p, -24f);
        Fingers(p, 8f);
    }

    static void Torque(System.Action<string, float, float, float> p)
    {
        p("hips", -12f, 6f, 8f);
        p("chest", -22f, -4f, 6f);
        p("head", 8f, 0f, 0f);
        p("thighL", -6f, 0f, -10f);
        p("shinL", 14f, 0f, 0f);
        p("thighR", 58f, 0f, 12f);
        p("shinR", 108f, 0f, 0f);
        p("armL", 16f, 0f, 48f);
        p("armR", 16f, 0f, -48f);
        p("forearmL", 12f, 0f, 0f);
        p("forearmR", 12f, 0f, 0f);
        Coat(p, 6f);
        Fingers(p, 8f);
    }

    static void Grind(System.Action<string, float, float, float> p, float lean)
    {
        p("hips", 10f, 8f, lean * 10f);
        p("chest", 18f, 6f, lean * 8f);
        p("thighL", 36f, 0f, -18f);
        p("shinL", 48f, 0f, 0f);
        p("thighR", 78f, 0f, 16f);
        p("shinR", 96f, 0f, 0f);
        p("armL", -10f, 0f, 36f);
        p("armR", 8f, 0f, -28f);
        Coat(p, -6f);
        Fingers(p, 12f);
    }

    static void Air(System.Action<string, float, float, float> p, float lean)
    {
        p("hips", 6f, 0f, lean * 12f);
        p("chest", 16f, 0f, lean * 14f);
        p("head", -8f, 0f, 0f);
        p("thighL", 36f, 0f, -8f);
        p("shinL", 48f, 0f, 0f);
        p("thighR", 18f, 0f, 10f);
        p("shinR", 28f, 0f, 0f);
        p("armL", -16f, 0f, 28f);
        p("armR", -8f, 0f, -32f);
        Coat(p, -4f);
        Fingers(p, 10f);
    }

    static void Land(System.Action<string, float, float, float> p)
    {
        p("chest", 28f, 0f, 0f);
        p("hips", 8f, 0f, 0f);
        p("thighL", 72f, 0f, -8f);
        p("thighR", 72f, 0f, 8f);
        p("shinL", 106f, 0f, 0f);
        p("shinR", 104f, 0f, 0f);
        p("armL", 24f, 0f, 16f);
        p("armR", 24f, 0f, -16f);
        Fingers(p, 16f);
    }

    static void Rocket(System.Action<string, float, float, float> p)
    {
        p("chest", 12f, 0f, 0f);
        p("thighL", 100f, 0f, -14f);
        p("thighR", 100f, 0f, 14f);
        p("shinL", 132f, 0f, 0f);
        p("shinR", 132f, 0f, 0f);
        p("armL", 70f, 0f, 10f);
        p("armR", 70f, 0f, -10f);
        p("forearmL", 70f, 0f, 0f);
        p("forearmR", 70f, 0f, 0f);
        Fingers(p, 90f);
    }

    static void Method(System.Action<string, float, float, float> p)
    {
        p("chest", -32f, 0f, 16f);
        p("hips", -14f, 0f, 8f);
        p("thighR", 34f, 0f, 20f);
        p("shinR", 88f, 0f, 0f);
        p("thighL", 16f, 0f, -8f);
        p("shinL", 20f, 0f, 0f);
        p("armR", -80f, 0f, -30f);
        p("armL", 18f, 0f, 22f);
        HandFingers(p, "L", 8f);
        HandFingers(p, "R", 88f);
    }

    static void Mute(System.Action<string, float, float, float> p)
    {
        p("chest", 22f, 12f, 8f);
        p("thighL", 96f, 0f, -18f);
        p("shinL", 120f, 0f, 0f);
        p("thighR", 14f, 0f, 8f);
        p("shinR", 16f, 0f, 0f);
        p("armR", 110f, 0f, -16f);
        p("forearmR", 36f, 0f, 0f);
        p("armL", -36f, 0f, 24f);
        HandFingers(p, "L", 6f);
        HandFingers(p, "R", 90f);
    }

    static void Karate(System.Action<string, float, float, float> p)
    {
        p("chest", 8f, 12f, 0f);
        p("thighL", 92f, 0f, -10f);
        p("shinL", 10f, 0f, 0f);
        p("thighR", -10f, 0f, 8f);
        p("armL", 20f, 0f, 18f);
        p("armR", -16f, 0f, -14f);
        Fingers(p, 8f);
    }

    static void Fish(System.Action<string, float, float, float> p)
    {
        p("hips", 28f, 0f, 0f);
        p("chest", 36f, 0f, 0f);
        p("thighL", 8f, 0f, -6f);
        p("thighR", -12f, 0f, 8f);
        p("shinL", 12f, 0f, 0f);
        p("shinR", 8f, 0f, 0f);
        p("armL", 78f, 0f, 8f);
        p("armR", 78f, 0f, -8f);
        p("forearmL", 24f, 0f, 0f);
        p("forearmR", 24f, 0f, 0f);
        Fingers(p, 48f);
    }

    static void Idle(System.Action<string, float, float, float> p, float u)
    {
        float b = Mathf.Sin(u * Mathf.PI * 2f);
        p("chest", 6f, 0f, b * 3f);
        p("hips", 2f, b * 4f, 0f);
        p("thighL", 10f, 0f, 6f);
        p("thighR", 8f, 0f, -6f);
        p("shinL", 18f, 0f, 0f);
        p("shinR", 16f, 0f, 0f);
        p("armL", 10f + b * 4f, 0f, 14f);
        p("armR", 8f - b * 4f, 0f, -14f);
        Fingers(p, 6f);
    }

    static void Shuffle(System.Action<string, float, float, float> p)
    {
        p("hips", 22f, 0f, 0f);
        p("chest", 28f, 0f, 0f);
        p("thighL", 34f, 0f, -4f);
        p("thighR", 34f, 0f, 4f);
        p("shinL", 74f, 0f, 0f);
        p("shinR", 74f, 0f, 0f);
        p("armL", 6f, 0f, 10f);
        p("armR", 6f, 0f, -10f);
        Coat(p, -4f);
        Fingers(p, 8f);
    }

    static void Wall(System.Action<string, float, float, float> p, float lean)
    {
        p("hips", 18f, 0f, lean * 10f);
        p("chest", 24f, 0f, 8f);
        p("thighL", 48f, 0f, -8f);
        p("shinL", 70f, 0f, 0f);
        p("thighR", 20f, 0f, 14f);
        p("shinR", 30f, 0f, 0f);
        p("armL", -20f, 0f, 40f);
        p("armR", -10f, 0f, -36f);
        Coat(p, -6f);
        Fingers(p, 10f);
    }

    static void Pole(System.Action<string, float, float, float> p)
    {
        p("chest", 12f, 20f, 0f);
        p("thighL", 60f, 0f, -10f);
        p("shinL", 80f, 0f, 0f);
        p("thighR", 40f, 0f, 12f);
        p("shinR", 50f, 0f, 0f);
        p("armL", -110f, 0f, 10f);
        p("armR", 20f, 0f, -16f);
        Fingers(p, 16f);
    }

    static void Hand(System.Action<string, float, float, float> p)
    {
        p("hips", -20f, 0f, 0f);
        p("chest", -10f, 0f, 0f);
        p("thighL", 80f, 0f, -12f);
        p("shinL", 90f, 0f, 0f);
        p("thighR", 70f, 0f, 16f);
        p("shinR", 80f, 0f, 0f);
        p("armL", 100f, 0f, 8f);
        p("armR", -30f, 0f, -20f);
        Fingers(p, 20f);
    }

    static void Soul(System.Action<string, float, float, float> p, bool acid)
    {
        float s = acid ? -1f : 1f;
        p("chest", 16f, 8f * s, 6f * s);
        p("thighL", acid ? 20f : 10f, 0f, acid ? 8f : -28f);
        p("shinL", acid ? 24f : 18f, 0f, 0f);
        p("thighR", acid ? 10f : 30f, 0f, acid ? -26f : 10f);
        p("shinR", acid ? 16f : 70f, 0f, 0f);
        p("armL", 10f, 0f, 30f);
        p("armR", 8f, 0f, -34f);
        Fingers(p, 12f);
    }

    static void Makio(System.Action<string, float, float, float> p)
    {
        p("chest", 20f, 6f, 0f);
        p("thighL", -16f, 0f, -8f);
        p("shinL", 18f, 0f, 0f);
        p("thighR", 64f, 0f, 10f);
        p("shinR", 100f, 0f, 0f);
        p("armL", -16f, 0f, 22f);
        p("armR", 12f, 0f, -18f);
        Fingers(p, 10f);
    }

    static void Mistrial(System.Action<string, float, float, float> p)
    {
        p("chest", 14f, -12f, 8f);
        p("thighL", 40f, 0f, 16f);
        p("shinL", 60f, 0f, 0f);
        p("thighR", 28f, 0f, -22f);
        p("shinR", 36f, 0f, 0f);
        p("armL", 8f, 0f, -20f);
        p("armR", 20f, 0f, 24f);
        Fingers(p, 12f);
    }

    static void Slide(System.Action<string, float, float, float> p, bool back)
    {
        p("hips", back ? -16f : 18f, 0f, 10f);
        p("chest", back ? -18f : 22f, 0f, 12f);
        p("thighL", 16f, 0f, -20f);
        p("shinL", 22f, 0f, 0f);
        p("thighR", 16f, 0f, 20f);
        p("shinR", 22f, 0f, 0f);
        p("armL", 12f, 0f, 36f);
        p("armR", 12f, 0f, -36f);
        Fingers(p, 8f);
    }

    static void Royal(System.Action<string, float, float, float> p)
    {
        p("chest", 8f, 10f, -6f);
        p("thighL", 50f, 0f, -8f);
        p("shinL", 40f, 0f, 0f);
        p("thighR", -20f, 0f, 14f);
        p("shinR", 16f, 0f, 0f);
        p("armR", 90f, 0f, -12f);
        p("forearmR", 30f, 0f, 0f);
        p("armL", -20f, 0f, 18f);
        Fingers(p, 24f);
    }

    static void UnityPose(System.Action<string, float, float, float> p)
    {
        p("chest", 18f, 0f, 14f);
        p("thighL", 22f, 0f, -6f);
        p("shinL", 30f, 0f, 0f);
        p("thighR", 22f, 0f, -4f);
        p("shinR", 30f, 0f, 0f);
        p("armL", 6f, 0f, 28f);
        p("armR", 6f, 0f, -8f);
        Fingers(p, 8f);
    }

    static void Ally(System.Action<string, float, float, float> p)
    {
        p("hips", 8f, 16f, 0f);
        p("chest", 12f, -18f, 8f);
        p("thighL", 70f, 0f, -12f);
        p("shinL", 90f, 0f, 0f);
        p("thighR", 18f, 0f, 16f);
        p("shinR", 24f, 0f, 0f);
        p("armL", -24f, 0f, 20f);
        p("armR", 16f, 0f, -30f);
        Fingers(p, 12f);
    }

    static void Safety(System.Action<string, float, float, float> p)
    {
        p("chest", 18f, -8f, -6f);
        p("thighR", 96f, 0f, 16f);
        p("shinR", 120f, 0f, 0f);
        p("thighL", 14f, 0f, -8f);
        p("armL", 108f, 0f, 16f);
        p("forearmL", 34f, 0f, 0f);
        p("armR", -30f, 0f, -20f);
        HandFingers(p, "L", 8f);
        HandFingers(p, "R", 86f);
    }

    static void CrossRocket(System.Action<string, float, float, float> p)
    {
        Rocket(p);
        p("armL", 64f, 18f, -12f);
        p("armR", 64f, -18f, 12f);
        p("forearmL", 80f, 0f, 0f);
        p("forearmR", 80f, 0f, 0f);
    }

    static void Bio(System.Action<string, float, float, float> p)
    {
        p("hips", 6f, 0f, 18f);
        p("chest", 10f, 8f, 22f);
        p("thighL", 40f, 0f, -10f);
        p("shinL", 50f, 0f, 0f);
        p("thighR", 24f, 0f, 16f);
        p("shinR", 30f, 0f, 0f);
        p("armL", -10f, 0f, 20f);
        p("armR", 16f, 0f, -28f);
        Fingers(p, 10f);
    }

    static void Stale(System.Action<string, float, float, float> p)
    {
        p("chest", -8f, 6f, 10f);
        p("thighR", 80f, 0f, 18f);
        p("shinR", 70f, 0f, 0f);
        p("thighL", 20f, 0f, -6f);
        p("armR", -70f, 0f, -24f);
        p("armL", 10f, 0f, 16f);
        HandFingers(p, "L", 6f);
        HandFingers(p, "R", 86f);
    }

    static void Abstract(System.Action<string, float, float, float> p)
    {
        p("chest", 16f, 22f, -8f);
        p("thighL", 36f, 0f, 14f);
        p("shinL", 40f, 0f, 0f);
        p("thighR", 28f, 0f, -18f);
        p("shinR", 34f, 0f, 0f);
        p("armL", 20f, 0f, -24f);
        p("armR", -16f, 0f, 20f);
        Fingers(p, 14f);
    }

    static void Lk(System.Action<string, float, float, float> p)
    {
        p("chest", 6f, -8f, 4f);
        p("thighL", 8f, 0f, -6f);
        p("shinL", 10f, 0f, 0f);
        p("thighR", 74f, 0f, 12f);
        p("shinR", 20f, 0f, 0f);
        p("armL", -80f, 0f, 12f);
        p("armR", 16f, 0f, -16f);
        Fingers(p, 10f);
    }

    static void Cork(System.Action<string, float, float, float> p)
    {
        p("hips", 20f, 0f, 16f);
        p("chest", 30f, 10f, 12f);
        p("thighL", 70f, 0f, -8f);
        p("shinL", 100f, 0f, 0f);
        p("thighR", 64f, 0f, 10f);
        p("shinR", 96f, 0f, 0f);
        p("armL", -20f, 0f, 16f);
        p("armR", 10f, 0f, -20f);
        Fingers(p, 16f);
    }

    static void Fingers(System.Action<string, float, float, float> p, float curl)
    {
        string[] digits = { "fingerIndex", "fingerMiddle", "fingerRing", "fingerPinky" };
        string[] sides = { "L", "R" };
        for (int s = 0; s < sides.Length; s++)
        {
            for (int d = 0; d < digits.Length; d++)
            {
                for (int j = 1; j <= 3; j++)
                    p(digits[d] + sides[s] + "0" + j, curl * (0.45f + j * 0.2f), 0f, 0f);
            }
            p("fingerThumb" + sides[s] + "01", curl * 0.35f, 0f, 18f);
            p("fingerThumb" + sides[s] + "02", curl * 0.4f, 0f, 0f);
            p("fingerThumb" + sides[s] + "03", curl * 0.3f, 0f, 0f);
        }
    }

    void Bend(string name, float x, float y, float z)
    {
        if (!bones.TryGetValue(name, out var bone) || bone.bone == null) return;
        bone.bone.localRotation = bone.rest * Quaternion.Euler(x, y, z);
    }

    public void Play(string state)
    {
        if (!ready || state == null) return;
        string extension = CanonicalJsrf(state, playing);
        if (extension != "") state = extension;
        if (state == playing) return;
        TrackStateChange(playing, state);
        previousPlaying = playing;
        fromRots.Clear();
        foreach (var kv in bones)
        {
            if (kv.Value.bone != null) fromRots[kv.Key] = kv.Value.bone.localRotation;
        }
        blendT = 0f;
        if (state != "Stride" && state != "Boost" && state != "Cruise" && state != "Grind" && state != "Shuffle") mixamoTime = 0f;
        playing = state;
    }

    public void Advance(float dt, float speed, bool boost, bool reversed = false)
    {
        motionSpeed = Mathf.Abs(speed);
        motionBoost = boost;
        motionReversed = reversed;
        float rate = Mathf.Clamp(speed / (boost ? 7f : 4.2f), 0.75f, 1.8f);
        mixamoTime += dt * rate * (reversed ? -1f : 1f);
    }

    public void SpinWheels(float speed, float dt)
    {
        motionSpeed = Mathf.Abs(speed);
        if (speed < 0.3f) return;
        float roll = speed / 0.034f * dt * Mathf.Rad2Deg;
        for (int i = 0; i < wheels.Count; i++)
            if (wheels[i] != null) wheels[i].Rotate(roll, 0f, 0f, Space.Self);
    }

    public static string TrickClip(string trick)
    {
        string extension = CanonicalJsrf(trick, "Air");
        if (extension != "") return extension;
        string k = trick.ToUpper();
        if (k.Contains("CROSS")) return "CrossRocket";
        if (k.Contains("ROCKET")) return "Rocket";
        if (k.Contains("METHOD")) return "Method";
        if (k.Contains("KARATE") || k.Contains("JUDO")) return "Karate";
        if (k.Contains("FISH") || k.Contains("FLYING")) return "Fish";
        if (k.Contains("SAFETY")) return "Safety";
        if (k.Contains("BIO")) return "Bio";
        if (k.Contains("STALE") || k.Contains("SHIFTY")) return "Stale";
        if (k.Contains("ABSTRACT")) return "Abstract";
        if (k.Contains("CORK")) return "Corkscrew";
        if (k.Contains("LK")) return "LK";
        if (k.Contains("SOUL")) return k.Contains("ACID") ? "AcidSoul" : "Soul";
        if (k.Contains("MAKIO")) return "Makio";
        if (k.Contains("MISTRAL") || k.Contains("MISTRIAL")) return "Mistrial";
        if (k.Contains("BACKSLIDE")) return "Backslide";
        if (k.Contains("FRONT")) return k.Contains("SLIDE") ? "Frontslide" : "Flip";
        if (k.Contains("TORQUE") || k.Contains("UNITY")) return k.Contains("UNITY") ? "Unity" : "Torque";
        if (k.Contains("ROYAL")) return "Royal";
        if (k.Contains("ALLY") || k.Contains("Oop")) return "AllyOop";
        if (k.Contains("MUTE")) return "Mute";
        if (k.Contains("BACK") || k.Contains("FLIP")) return "Flip";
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

    // ---- Additive JSRF fluidity and movement extensions ----
    struct Spring
    {
        public float value;
        public float velocity;
    }

    class JsrfPose
    {
        public float drop;
        public float leftFingers;
        public float rightFingers;
        public readonly Dictionary<string, Vector3> angles = new Dictionary<string, Vector3>();
    }

    readonly Dictionary<string, Quaternion> rigRest = new Dictionary<string, Quaternion>();
    Transform fluidityRig;
    Transform hipTransform;
    Vector3 hipRest;
    Vector3 rigForward = Vector3.back;
    Vector3 rigRight = Vector3.left;
    Spring carveSpring, gazeSpring, landSpring, clothSpring, clothSideSpring;
    readonly Spring[] clothChain = new Spring[4];
    readonly Spring[] clothSideChain = new Spring[4];
    float carveLean;
    string previousPlaying = "";
    string overlay = "";
    float overlayTime;
    float stateTime;
    float burstTime = 10f;
    float pumpPhase;
    float motionSpeed;
    float weightShift;
    bool motionBoost;
    bool motionReversed;
    bool previousBoost;
    int unityComboStep;
    float comboGap;
    string comboContext = "";
    float wallSideUnity = 1f;

    public string ActiveExtension => overlayTime > 0f ? overlay : (JsrfPoses.ContainsKey(playing) ? playing : AutomaticExtension());
    public int ComboStep => unityComboStep;

    static readonly Dictionary<string, JsrfPose> JsrfPoses = BuildJsrfPoses();

    static Dictionary<string, JsrfPose> BuildJsrfPoses()
    {
        var d = new Dictionary<string, JsrfPose>();
        AddJsrf(d, "PUMP", -0.09f, 12.0f, 12.0f, "hips", new Vector3(12.0f, 0.0f, 0.0f), "spine", new Vector3(8.0f, 0.0f, 0.0f), "chest", new Vector3(6.0f, 0.0f, 0.0f), "head", new Vector3(-12.0f, 0.0f, 0.0f), "thighL", new Vector3(42.0f, 0.0f, 6.0f), "shinL", new Vector3(-62.0f, 0.0f, 0.0f), "thighR", new Vector3(38.0f, 0.0f, -6.0f), "shinR", new Vector3(-58.0f, 0.0f, 0.0f), "armL", new Vector3(12.0f, 0.0f, 38.0f), "forearmL", new Vector3(24.0f, 0.0f, 0.0f), "armR", new Vector3(12.0f, 0.0f, -38.0f), "forearmR", new Vector3(24.0f, 0.0f, 0.0f));
        AddJsrf(d, "PRELOAD", -0.18f, 22.0f, 22.0f, "hips", new Vector3(18.0f, 0.0f, 0.0f), "spine", new Vector3(16.0f, 0.0f, 0.0f), "chest", new Vector3(10.0f, 0.0f, 0.0f), "head", new Vector3(-24.0f, 0.0f, 0.0f), "thighL", new Vector3(72.0f, 0.0f, 8.0f), "shinL", new Vector3(-104.0f, 0.0f, 0.0f), "thighR", new Vector3(68.0f, 0.0f, -8.0f), "shinR", new Vector3(-100.0f, 0.0f, 0.0f), "armL", new Vector3(-38.0f, 0.0f, 22.0f), "forearmL", new Vector3(18.0f, 0.0f, 0.0f), "armR", new Vector3(-38.0f, 0.0f, -22.0f), "forearmR", new Vector3(18.0f, 0.0f, 0.0f));
        AddJsrf(d, "BOOST_DASH", -0.19f, 65.0f, 65.0f, "hips", new Vector3(42.0f, 0.0f, 0.0f), "spine", new Vector3(18.0f, 0.0f, 0.0f), "chest", new Vector3(12.0f, 0.0f, 0.0f), "head", new Vector3(-48.0f, 0.0f, 0.0f), "thighL", new Vector3(62.0f, 0.0f, 4.0f), "shinL", new Vector3(-48.0f, 0.0f, 0.0f), "thighR", new Vector3(28.0f, 0.0f, -4.0f), "shinR", new Vector3(-36.0f, 0.0f, 0.0f), "armL", new Vector3(-112.0f, 0.0f, 12.0f), "forearmL", new Vector3(8.0f, 0.0f, 0.0f), "armR", new Vector3(-112.0f, 0.0f, -12.0f), "forearmR", new Vector3(8.0f, 0.0f, 0.0f));
        AddJsrf(d, "AIR_BOOST", -0.05f, 70.0f, 70.0f, "hips", new Vector3(58.0f, 0.0f, 0.0f), "spine", new Vector3(16.0f, 0.0f, 0.0f), "chest", new Vector3(10.0f, 0.0f, 0.0f), "head", new Vector3(-55.0f, 0.0f, 0.0f), "thighL", new Vector3(100.0f, 0.0f, 5.0f), "shinL", new Vector3(-112.0f, 0.0f, 0.0f), "thighR", new Vector3(38.0f, 0.0f, -5.0f), "shinR", new Vector3(-18.0f, 0.0f, 0.0f), "armL", new Vector3(-135.0f, 0.0f, 10.0f), "forearmL", new Vector3(5.0f, 0.0f, 0.0f), "armR", new Vector3(-135.0f, 0.0f, -10.0f), "forearmR", new Vector3(5.0f, 0.0f, 0.0f));
        AddJsrf(d, "GROUND_COMBO_1", -0.07f, 12.0f, 18.0f, "hips", new Vector3(10.0f, 22.0f, 0.0f), "spine", new Vector3(6.0f, 12.0f, 0.0f), "chest", new Vector3(4.0f, 18.0f, 0.0f), "head", new Vector3(-8.0f, -20.0f, 0.0f), "thighL", new Vector3(38.0f, 0.0f, 10.0f), "shinL", new Vector3(-52.0f, 0.0f, 0.0f), "thighR", new Vector3(-18.0f, 0.0f, -28.0f), "shinR", new Vector3(-30.0f, 0.0f, 0.0f), "armL", new Vector3(78.0f, 0.0f, 35.0f), "forearmL", new Vector3(20.0f, 0.0f, 0.0f), "armR", new Vector3(-30.0f, 0.0f, -48.0f), "forearmR", new Vector3(35.0f, 0.0f, 0.0f));
        AddJsrf(d, "GROUND_COMBO_2", -0.12f, 18.0f, 12.0f, "hips", new Vector3(16.0f, -24.0f, 0.0f), "spine", new Vector3(8.0f, -14.0f, 0.0f), "chest", new Vector3(6.0f, -20.0f, 0.0f), "head", new Vector3(-12.0f, 22.0f, 0.0f), "thighL", new Vector3(-16.0f, 0.0f, 28.0f), "shinL", new Vector3(-28.0f, 0.0f, 0.0f), "thighR", new Vector3(58.0f, 0.0f, -8.0f), "shinR", new Vector3(-82.0f, 0.0f, 0.0f), "armL", new Vector3(-25.0f, 0.0f, 55.0f), "forearmL", new Vector3(40.0f, 0.0f, 0.0f), "armR", new Vector3(100.0f, 0.0f, -30.0f), "forearmR", new Vector3(15.0f, 0.0f, 0.0f));
        AddJsrf(d, "GROUND_COMBO_3", -0.05f, 8.0f, 8.0f, "hips", new Vector3(4.0f, 0.0f, 0.0f), "spine", new Vector3(-6.0f, 0.0f, 0.0f), "chest", new Vector3(-8.0f, 0.0f, 0.0f), "head", new Vector3(4.0f, 0.0f, 0.0f), "thighL", new Vector3(82.0f, 0.0f, 12.0f), "shinL", new Vector3(-18.0f, 0.0f, 0.0f), "thighR", new Vector3(24.0f, 0.0f, -8.0f), "shinR", new Vector3(-48.0f, 0.0f, 0.0f), "armL", new Vector3(145.0f, 0.0f, 38.0f), "forearmL", new Vector3(12.0f, 0.0f, 0.0f), "armR", new Vector3(145.0f, 0.0f, -38.0f), "forearmR", new Vector3(12.0f, 0.0f, 0.0f));
        AddJsrf(d, "AIR_COMBO_1", 0.0f, 90.0f, 10.0f, "hips", new Vector3(12.0f, 12.0f, 0.0f), "spine", new Vector3(18.0f, 8.0f, 0.0f), "chest", new Vector3(10.0f, 0.0f, 0.0f), "head", new Vector3(-16.0f, 0.0f, 0.0f), "thighL", new Vector3(100.0f, 0.0f, 8.0f), "shinL", new Vector3(-124.0f, 0.0f, 0.0f), "thighR", new Vector3(18.0f, 0.0f, -12.0f), "shinR", new Vector3(-30.0f, 0.0f, 0.0f), "armL", new Vector3(62.0f, 0.0f, 8.0f), "forearmL", new Vector3(38.0f, 0.0f, 0.0f), "armR", new Vector3(10.0f, 0.0f, -100.0f), "forearmR", new Vector3(12.0f, 0.0f, 0.0f));
        AddJsrf(d, "AIR_COMBO_2", 0.0f, 10.0f, 90.0f, "hips", new Vector3(-8.0f, -18.0f, 0.0f), "spine", new Vector3(-12.0f, -12.0f, 0.0f), "chest", new Vector3(-10.0f, -10.0f, 0.0f), "head", new Vector3(12.0f, 12.0f, 0.0f), "thighL", new Vector3(12.0f, 0.0f, 32.0f), "shinL", new Vector3(-22.0f, 0.0f, 0.0f), "thighR", new Vector3(76.0f, 0.0f, -18.0f), "shinR", new Vector3(-118.0f, 0.0f, 0.0f), "armL", new Vector3(130.0f, 0.0f, 48.0f), "forearmL", new Vector3(18.0f, 0.0f, 0.0f), "armR", new Vector3(-28.0f, 0.0f, -28.0f), "forearmR", new Vector3(62.0f, 0.0f, 0.0f));
        AddJsrf(d, "AIR_COMBO_3", 0.0f, 90.0f, 90.0f, "hips", new Vector3(20.0f, 0.0f, 0.0f), "spine", new Vector3(22.0f, 0.0f, 0.0f), "chest", new Vector3(12.0f, 0.0f, 0.0f), "head", new Vector3(-28.0f, 0.0f, 0.0f), "thighL", new Vector3(112.0f, 0.0f, 12.0f), "shinL", new Vector3(-132.0f, 0.0f, 0.0f), "thighR", new Vector3(108.0f, 0.0f, -12.0f), "shinR", new Vector3(-128.0f, 0.0f, 0.0f), "armL", new Vector3(72.0f, 0.0f, 18.0f), "forearmL", new Vector3(62.0f, 0.0f, 0.0f), "armR", new Vector3(72.0f, 0.0f, -18.0f), "forearmR", new Vector3(62.0f, 0.0f, 0.0f));
        AddJsrf(d, "GRIND_COMBO_1", -0.06f, 10.0f, 14.0f, "hips", new Vector3(8.0f, 18.0f, 0.0f), "spine", new Vector3(8.0f, 14.0f, 0.0f), "chest", new Vector3(4.0f, 12.0f, 0.0f), "head", new Vector3(-10.0f, -18.0f, 0.0f), "thighL", new Vector3(28.0f, 0.0f, 4.0f), "shinL", new Vector3(-42.0f, 0.0f, 0.0f), "thighR", new Vector3(62.0f, 0.0f, -24.0f), "shinR", new Vector3(-88.0f, 0.0f, 0.0f), "armL", new Vector3(35.0f, 0.0f, 88.0f), "forearmL", new Vector3(12.0f, 0.0f, 0.0f), "armR", new Vector3(-20.0f, 0.0f, -65.0f), "forearmR", new Vector3(28.0f, 0.0f, 0.0f));
        AddJsrf(d, "GRIND_COMBO_2", -0.08f, 14.0f, 88.0f, "hips", new Vector3(12.0f, -20.0f, 0.0f), "spine", new Vector3(14.0f, -16.0f, 0.0f), "chest", new Vector3(8.0f, -12.0f, 0.0f), "head", new Vector3(-16.0f, 18.0f, 0.0f), "thighL", new Vector3(58.0f, 0.0f, 26.0f), "shinL", new Vector3(-96.0f, 0.0f, 0.0f), "thighR", new Vector3(26.0f, 0.0f, -4.0f), "shinR", new Vector3(-40.0f, 0.0f, 0.0f), "armL", new Vector3(120.0f, 0.0f, 42.0f), "forearmL", new Vector3(20.0f, 0.0f, 0.0f), "armR", new Vector3(48.0f, 0.0f, -12.0f), "forearmR", new Vector3(48.0f, 0.0f, 0.0f));
        AddJsrf(d, "GRIND_COMBO_3", -0.04f, 8.0f, 8.0f, "hips", new Vector3(-4.0f, 0.0f, 0.0f), "spine", new Vector3(-10.0f, 0.0f, 0.0f), "chest", new Vector3(-8.0f, 28.0f, 0.0f), "head", new Vector3(10.0f, -16.0f, 0.0f), "thighL", new Vector3(20.0f, 0.0f, 5.0f), "shinL", new Vector3(-32.0f, 0.0f, 0.0f), "thighR", new Vector3(-38.0f, 0.0f, -18.0f), "shinR", new Vector3(-62.0f, 0.0f, 0.0f), "armL", new Vector3(155.0f, 0.0f, 28.0f), "forearmL", new Vector3(10.0f, 0.0f, 0.0f), "armR", new Vector3(70.0f, 0.0f, -85.0f), "forearmR", new Vector3(10.0f, 0.0f, 0.0f));
        AddJsrf(d, "WALL_TRANSFER", -0.02f, 12.0f, 12.0f, "hips", new Vector3(8.0f, 0.0f, -12.0f), "spine", new Vector3(6.0f, 0.0f, -8.0f), "chest", new Vector3(4.0f, 0.0f, -4.0f), "head", new Vector3(-8.0f, 12.0f, 10.0f), "thighL", new Vector3(64.0f, 0.0f, 12.0f), "shinL", new Vector3(-92.0f, 0.0f, 0.0f), "thighR", new Vector3(-12.0f, 0.0f, -38.0f), "shinR", new Vector3(-12.0f, 0.0f, 0.0f), "armL", new Vector3(65.0f, 0.0f, 62.0f), "forearmL", new Vector3(30.0f, 0.0f, 0.0f), "armR", new Vector3(-35.0f, 0.0f, -72.0f), "forearmR", new Vector3(15.0f, 0.0f, 0.0f));
        AddJsrf(d, "BILLBOARD_TRANSFER", -0.02f, 8.0f, 8.0f, "hips", new Vector3(4.0f, 24.0f, -8.0f), "spine", new Vector3(2.0f, 18.0f, -6.0f), "chest", new Vector3(0.0f, 16.0f, 0.0f), "head", new Vector3(0.0f, 18.0f, 6.0f), "thighL", new Vector3(38.0f, 0.0f, 28.0f), "shinL", new Vector3(-64.0f, 0.0f, 0.0f), "thighR", new Vector3(-20.0f, 0.0f, -48.0f), "shinR", new Vector3(-18.0f, 0.0f, 0.0f), "armL", new Vector3(150.0f, 0.0f, 55.0f), "forearmL", new Vector3(18.0f, 0.0f, 0.0f), "armR", new Vector3(20.0f, 0.0f, -100.0f), "forearmR", new Vector3(12.0f, 0.0f, 0.0f));
        AddJsrf(d, "POLE_SPIRAL", -0.04f, 92.0f, 92.0f, "hips", new Vector3(8.0f, 28.0f, 10.0f), "spine", new Vector3(4.0f, 24.0f, 6.0f), "chest", new Vector3(0.0f, 20.0f, 0.0f), "head", new Vector3(-6.0f, 18.0f, -8.0f), "thighL", new Vector3(62.0f, 0.0f, -8.0f), "shinL", new Vector3(-88.0f, 0.0f, 0.0f), "thighR", new Vector3(18.0f, 0.0f, 12.0f), "shinR", new Vector3(-52.0f, 0.0f, 0.0f), "armL", new Vector3(82.0f, 0.0f, -12.0f), "forearmL", new Vector3(62.0f, 0.0f, 0.0f), "armR", new Vector3(76.0f, 0.0f, 18.0f), "forearmR", new Vector3(70.0f, 0.0f, 0.0f));
        AddJsrf(d, "POLE_LAUNCH", 0.02f, 18.0f, 18.0f, "hips", new Vector3(-4.0f, 12.0f, 0.0f), "spine", new Vector3(-6.0f, 16.0f, 0.0f), "chest", new Vector3(-4.0f, 12.0f, 0.0f), "head", new Vector3(8.0f, 10.0f, 0.0f), "thighL", new Vector3(8.0f, 0.0f, 3.0f), "shinL", new Vector3(-12.0f, 0.0f, 0.0f), "thighR", new Vector3(72.0f, 0.0f, -6.0f), "shinR", new Vector3(-110.0f, 0.0f, 0.0f), "armL", new Vector3(168.0f, 0.0f, 12.0f), "forearmL", new Vector3(8.0f, 0.0f, 0.0f), "armR", new Vector3(158.0f, 0.0f, -16.0f), "forearmR", new Vector3(12.0f, 0.0f, 0.0f));
        AddJsrf(d, "VERT_STALL", -0.03f, 90.0f, 8.0f, "hips", new Vector3(-18.0f, 0.0f, 0.0f), "spine", new Vector3(-12.0f, 0.0f, 8.0f), "chest", new Vector3(-8.0f, 0.0f, 6.0f), "head", new Vector3(22.0f, 0.0f, 0.0f), "thighL", new Vector3(96.0f, 0.0f, 18.0f), "shinL", new Vector3(-118.0f, 0.0f, 0.0f), "thighR", new Vector3(48.0f, 0.0f, -38.0f), "shinR", new Vector3(-38.0f, 0.0f, 0.0f), "armL", new Vector3(65.0f, 0.0f, 12.0f), "forearmL", new Vector3(42.0f, 0.0f, 0.0f), "armR", new Vector3(140.0f, 0.0f, -62.0f), "forearmR", new Vector3(16.0f, 0.0f, 0.0f));
        AddJsrf(d, "VERT_TRANSFER", 0.0f, 12.0f, 86.0f, "hips", new Vector3(22.0f, -28.0f, 0.0f), "spine", new Vector3(12.0f, -18.0f, 0.0f), "chest", new Vector3(6.0f, -14.0f, 0.0f), "head", new Vector3(-20.0f, 24.0f, 0.0f), "thighL", new Vector3(-22.0f, 0.0f, 24.0f), "shinL", new Vector3(-28.0f, 0.0f, 0.0f), "thighR", new Vector3(88.0f, 0.0f, -10.0f), "shinR", new Vector3(-108.0f, 0.0f, 0.0f), "armL", new Vector3(100.0f, 0.0f, 78.0f), "forearmL", new Vector3(14.0f, 0.0f, 0.0f), "armR", new Vector3(55.0f, 0.0f, -10.0f), "forearmR", new Vector3(45.0f, 0.0f, 0.0f));
        AddJsrf(d, "MANUAL", -0.1f, 10.0f, 10.0f, "hips", new Vector3(-8.0f, 0.0f, 0.0f), "spine", new Vector3(8.0f, 0.0f, 0.0f), "chest", new Vector3(6.0f, 0.0f, 0.0f), "head", new Vector3(-4.0f, 0.0f, 0.0f), "thighL", new Vector3(30.0f, 0.0f, 5.0f), "shinL", new Vector3(-48.0f, 0.0f, 0.0f), "thighR", new Vector3(48.0f, 0.0f, -8.0f), "shinR", new Vector3(-30.0f, 0.0f, 0.0f), "footL", new Vector3(-18.0f, 0.0f, 0.0f), "footR", new Vector3(12.0f, 0.0f, 0.0f), "armL", new Vector3(28.0f, 0.0f, 72.0f), "forearmL", new Vector3(18.0f, 0.0f, 0.0f), "armR", new Vector3(-18.0f, 0.0f, -68.0f), "forearmR", new Vector3(22.0f, 0.0f, 0.0f));
        AddJsrf(d, "MANUAL_TOE", -0.11f, 10.0f, 10.0f, "hips", new Vector3(18.0f, 0.0f, 0.0f), "spine", new Vector3(12.0f, 0.0f, 0.0f), "chest", new Vector3(6.0f, 0.0f, 0.0f), "head", new Vector3(-20.0f, 0.0f, 0.0f), "thighL", new Vector3(52.0f, 0.0f, 8.0f), "shinL", new Vector3(-38.0f, 0.0f, 0.0f), "thighR", new Vector3(38.0f, 0.0f, -5.0f), "shinR", new Vector3(-58.0f, 0.0f, 0.0f), "footL", new Vector3(-12.0f, 0.0f, 0.0f), "footR", new Vector3(20.0f, 0.0f, 0.0f), "armL", new Vector3(-12.0f, 0.0f, 64.0f), "forearmL", new Vector3(24.0f, 0.0f, 0.0f), "armR", new Vector3(32.0f, 0.0f, -70.0f), "forearmR", new Vector3(16.0f, 0.0f, 0.0f));
        AddJsrf(d, "CESS_SLIDE", -0.15f, 8.0f, 8.0f, "hips", new Vector3(8.0f, 38.0f, 12.0f), "spine", new Vector3(8.0f, -12.0f, 4.0f), "chest", new Vector3(4.0f, -18.0f, 0.0f), "head", new Vector3(-10.0f, -12.0f, -8.0f), "thighL", new Vector3(38.0f, 0.0f, 30.0f), "shinL", new Vector3(-58.0f, 0.0f, 0.0f), "thighR", new Vector3(52.0f, 0.0f, -22.0f), "shinR", new Vector3(-78.0f, 0.0f, 0.0f), "footL", new Vector3(0.0f, 0.0f, 18.0f), "footR", new Vector3(0.0f, 0.0f, 18.0f), "armL", new Vector3(18.0f, 0.0f, 82.0f), "forearmL", new Vector3(16.0f, 0.0f, 0.0f), "armR", new Vector3(-12.0f, 0.0f, -42.0f), "forearmR", new Vector3(38.0f, 0.0f, 0.0f));
        return d;
    }
    static void AddJsrf(Dictionary<string, JsrfPose> d, string name, float drop, float left, float right, params object[] values)
    {
        var pose = new JsrfPose { drop = drop, leftFingers = left, rightFingers = right };
        for (int i = 0; i + 1 < values.Length; i += 2)
            pose.angles[(string)values[i]] = (Vector3)values[i + 1];
        d[name] = pose;
    }

    static string CanonicalJsrf(string value, string context)
    {
        if (string.IsNullOrEmpty(value)) return "";
        string n = value.ToUpperInvariant().Replace(" ", "_").Replace("-", "_");
        switch (n)
        {
            case "SKATE_PUMP": return "PUMP";
            case "CROUCH_PRELOAD": case "CROUCH": return "PRELOAD";
            case "GROUND_BOOST": return "BOOST_DASH";
            case "AIR_BOOST_BURST": return "AIR_BOOST";
            case "BILLBOARD_RIDE": return "BILLBOARD_TRANSFER";
            case "POWER_POLE": case "VERTICAL_GRIND": return "POLE_SPIRAL";
            case "VERT": case "HALFPIPE": return "VERT_STALL";
            case "HEEL_MANUAL": return "MANUAL";
            case "TOE_MANUAL": return "MANUAL_TOE";
            case "CESSSLIDE": return "CESS_SLIDE";
        }
        if (JsrfPoses.ContainsKey(n)) return n;
        if (n.Length == 6 && n.StartsWith("COMBO_", System.StringComparison.Ordinal))
        {
            int step = n[5] - '0';
            if (step >= 1 && step <= 3)
            {
                string prefix = IsGround(context) ? "GROUND" : (IsGrind(context) ? "GRIND" : "AIR");
                return prefix + "_COMBO_" + step;
            }
        }
        return "";
    }

    static bool IsGround(string state)
    {
        return state == "Idle" || state == "Stride" || state == "Cruise" || state == "Boost" ||
               state == "Land" || state == "Brake" || state == "Shuffle";
    }

    static bool IsGrind(string state)
    {
        return state == "Grind" || state == "Soul" || state == "AcidSoul" || state == "Makio" ||
               state == "Mistrial" || state == "Frontslide" || state == "Backslide" ||
               state == "Royal" || state.StartsWith("GRIND_COMBO_", System.StringComparison.Ordinal);
    }

    static bool IsTrick(string state)
    {
        switch (state)
        {
            case "Rocket": case "Method": case "Mute": case "Karate": case "Fish":
            case "Flip": case "Tuck": case "Unity": case "AllyOop": case "Safety":
            case "CrossRocket": case "Bio": case "Stale": case "Shifty":
            case "Abstract": case "LK": case "Corkscrew":
                return true;
            default:
                return state.Contains("_COMBO_");
        }
    }

    static bool IsCloth(string n)
    {
        return n.StartsWith("coat", System.StringComparison.Ordinal) || n.StartsWith("hair", System.StringComparison.Ordinal);
    }

    static bool IsAttachment(string n)
    {
        string low = n.ToLowerInvariant();
        return low.StartsWith("socket", System.StringComparison.Ordinal) || low.Contains("socket_") ||
               low.StartsWith("wheel", System.StringComparison.Ordinal) || low.Contains("_wheel") ||
               low.StartsWith("trail", System.StringComparison.Ordinal);
    }

    static Quaternion NormalizeRotation(Quaternion q)
    {
        float m = Mathf.Sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
        if (m < 0.000001f) return Quaternion.identity;
        float inv = 1f / m;
        return new Quaternion(q.x * inv, q.y * inv, q.z * inv, q.w * inv);
    }

    static void StepSpring(ref Spring spring, float target, float hz, float dt)
    {
        if (dt <= 0f) return;
        float omega = 2f * Mathf.PI * hz;
        float x = spring.value - target;
        float c = spring.velocity + omega * x;
        float decay = Mathf.Exp(-omega * dt);
        spring.value = target + (x + c * dt) * decay;
        spring.velocity = (spring.velocity - omega * c * dt) * decay;
    }

    void BindFluidity(Transform rig)
    {
        fluidityRig = rig;
        rigRest.Clear();
        foreach (var kv in bones)
        {
            if (kv.Value.bone != null)
                rigRest[kv.Key] = Quaternion.Inverse(rig.rotation) * kv.Value.bone.rotation;
        }
        rigForward = Vector3.back;
        if (rigRest.TryGetValue("head", out var headRest))
        {
            Vector3 forward = headRest * Vector3.forward;
            forward.y = 0f;
            if (forward.sqrMagnitude > 0.01f) rigForward = forward.normalized;
        }
        rigRight = Vector3.Cross(Vector3.up, rigForward).normalized;
        hipTransform = bones.TryGetValue("hips", out var hip) ? hip.bone : null;
        if (hipTransform != null) hipRest = hipTransform.localPosition;

        carveSpring = gazeSpring = landSpring = clothSpring = clothSideSpring = new Spring();
        for (int i = 0; i < 4; i++)
        {
            clothChain[i] = new Spring();
            clothSideChain[i] = new Spring();
        }
        carveLean = 0f;
        previousPlaying = "";
        overlay = "";
        overlayTime = 0f;
        stateTime = 0f;
        burstTime = 10f;
        pumpPhase = 0f;
        motionSpeed = 0f;
        weightShift = 0f;
        motionBoost = false;
        previousBoost = false;
        motionReversed = false;
        unityComboStep = 0;
        comboGap = 0f;
        comboContext = "";
        blendT = 1f;
        hipDrop = 0f;
    }

    void TrackStateChange(string from, string to)
    {
        stateTime = 0f;
        overlay = "";
        overlayTime = 0f;
        if (to == "Wall")
            wallSideUnity = steer < 0f ? -1f : 1f;

        if (to == "Air" && from == "Wall")
        {
            overlay = "WALL_TRANSFER";
            overlayTime = 0.30f;
        }
        else if (to == "Air" && (from == "Pole" || from == "POLE_SPIRAL"))
        {
            overlay = "POLE_LAUNCH";
            overlayTime = 0.34f;
        }
        else if (to == "Air" && IsGround(from))
        {
            overlay = "PRELOAD";
            overlayTime = 0.09f;
        }
        else if (to == "Air" && IsGrind(from))
        {
            overlay = "VERT_TRANSFER";
            overlayTime = 0.24f;
        }

        string context = "";
        if (IsGrind(to) && IsGrind(from)) context = "GRIND";
        else if (IsTrick(to))
        {
            if (to.StartsWith("GROUND_", System.StringComparison.Ordinal)) context = "SKATE";
            else if (to.StartsWith("GRIND_", System.StringComparison.Ordinal)) context = "GRIND";
            else if (to.StartsWith("AIR_", System.StringComparison.Ordinal)) context = "AIR";
            else context = (IsGround(from) || comboContext == "SKATE") ? "SKATE" : "AIR";
        }
        if (context != "")
        {
            if (comboContext != context || comboGap > 0.85f) unityComboStep = 0;
            unityComboStep = unityComboStep % 3 + 1;
            comboContext = context;
            comboGap = 0f;
            if (context == "GRIND" && !JsrfPoses.ContainsKey(to))
            {
                overlay = "GRIND_COMBO_" + unityComboStep;
                overlayTime = 0.30f;
            }
        }
    }

    string AutomaticExtension()
    {
        if (playing == "Pole") return "POLE_SPIRAL";
        if (playing == "Air" && motionBoost) return "AIR_BOOST";
        return "";
    }

    static float TransitionDuration(string state, string previous)
    {
        if (JsrfPoses.ContainsKey(state))
        {
            if (state == "MANUAL" || state == "MANUAL_TOE" || state == "CESS_SLIDE" || state == "PUMP") return 0.14f;
            if (state == "WALL_TRANSFER" || state == "BILLBOARD_TRANSFER" || state == "POLE_LAUNCH") return 0.06f;
            return 0.07f;
        }
        if (IsGrind(state)) return 0.06f;
        if (IsTrick(state) || state == "Wall") return 0.07f;
        if (state == "Land" || state == "Brake") return 0.08f;
        if (previous == "Land") return 0.20f;
        if (state == "Boost" || state == "Air") return 0.12f;
        return 0.15f;
    }

    static float TransitionWeight(float t, string state, string previous)
    {
        float x = Mathf.Clamp01(t);
        float smooth = x * x * (3f - 2f * x);
        if (previous == "Land" && IsGround(state)) return smooth;
        bool fast = IsGrind(state) || IsTrick(state) || state == "Wall" || state == "Land" ||
                    state == "Brake" || state == "Boost" ||
                    (JsrfPoses.ContainsKey(state) && state != "MANUAL" && state != "MANUAL_TOE" &&
                     state != "CESS_SLIDE" && state != "PUMP");
        float easeOut = 1f - (1f - x) * (1f - x);
        return Mathf.Lerp(smooth, easeOut, fast ? 0.55f : 0.25f);
    }

    void UpdateFluidity(float dt)
    {
        stateTime += dt;
        if (overlayTime > 0f)
        {
            overlayTime -= dt;
            if (overlayTime <= 0f)
            {
                overlayTime = 0f;
                overlay = "";
                CaptureBlend();
            }
        }

        // Unity's positive yaw turns right; the shared pose layer uses positive left.
        float targetSteer = Mathf.Clamp(-steer, -1f, 1f);
        float hz = Mathf.Abs(targetSteer) > Mathf.Abs(carveSpring.value) ? 4.2f : 3.3f;
        StepSpring(ref carveSpring, targetSteer, hz, dt);
        StepSpring(ref gazeSpring, targetSteer, 5.5f, dt);
        carveLean = carveSpring.value;

        bool boosting = playing == "Boost" || playing == "BOOST_DASH" || playing == "AIR_BOOST" ||
                        (playing == "Air" && motionBoost);
        if (boosting && !previousBoost) burstTime = 0f;
        else burstTime += dt;
        previousBoost = boosting;
        if (playing != "Air") motionBoost = playing == "Boost" || playing == "BOOST_DASH";

        float speedNorm = Mathf.Clamp(motionSpeed / 12f, 0f, 1.6f);
        pumpPhase += dt * Mathf.Lerp(5f, 8f, Mathf.Clamp01(speedNorm));

        bool landing = playing == "Land";
        float landHz = landing ? 7f : (IsGround(playing) ? 2f : 5f);
        StepSpring(ref landSpring, landing ? 1f : 0f, landHz, dt);
        landSpring.value = Mathf.Clamp01(landSpring.value);

        if (!IsTrick(playing) && !IsGrind(playing))
        {
            comboGap += dt;
            if (comboGap > 0.85f)
            {
                unityComboStep = 0;
                comboContext = "";
            }
        }

        float shift = 0f;
        if (playing == "Stride") shift = -Mathf.Sin(mixamoTime * 2f * Mathf.PI) * 0.025f;
        else if (playing == "Cruise" || playing == "Boost") shift = -carveLean * 0.018f;
        weightShift = Mathf.Lerp(weightShift, shift, 1f - Mathf.Exp(-dt / 0.07f));

        float clothTarget = -Mathf.Clamp(speedNorm, 0f, 1.4f) * 20f - (boosting ? 10f : 0f);
        if (playing == "Idle") clothTarget = 0f;
        if (playing == "Brake") clothTarget = 10f;
        clothTarget -= landSpring.value * 4f;
        StepSpring(ref clothSpring, clothTarget, 3.2f, dt);
        clothSpring.value = Mathf.Clamp(clothSpring.value, -40f, 16f);
        StepSpring(ref clothSideSpring, carveLean * 6f, 2.8f, dt);
        for (int i = 0; i < 4; i++)
        {
            if (i == 0)
            {
                clothChain[i] = clothSpring;
                clothSideChain[i] = clothSideSpring;
            }
            else
            {
                StepSpring(ref clothChain[i], clothChain[i - 1].value, 3.6f - 0.25f * i, dt);
                StepSpring(ref clothSideChain[i], clothSideChain[i - 1].value, 3.4f - 0.25f * i, dt);
            }
        }
    }

    void CaptureBlend()
    {
        fromRots.Clear();
        foreach (var kv in bones)
            if (kv.Value.bone != null && !IsAttachment(kv.Value.bone.name))
                fromRots[kv.Key] = kv.Value.bone.localRotation;
        blendT = 0f;
    }

    Vector3 SemanticAxis(string n, int channel)
    {
        bool upward = n == "hips" || n == "spine" || n == "spine1" || n == "chest" || n == "head";
        Vector3 distal = upward ? Vector3.up : Vector3.down;
        Vector3 left = -rigRight;
        if (channel == 0) return Vector3.Cross(distal, rigForward).normalized;
        if (channel == 1) return Vector3.Cross(rigForward, left).normalized;
        return Vector3.Cross(distal, left).normalized;
    }

    void OffsetBone(string n, Vector3 axis, float degrees)
    {
        if (n == "footL" && !bones.ContainsKey(n)) n = "shoeL";
        if (n == "footR" && !bones.ContainsKey(n)) n = "shoeR";
        if (Mathf.Abs(degrees) < 0.00001f) return;
        if (!bones.TryGetValue(n, out var bone) || bone.bone == null || !rigRest.TryGetValue(n, out var globalRest)) return;
        Vector3 localAxis = (Quaternion.Inverse(globalRest) * axis).normalized;
        Quaternion offset = Quaternion.AngleAxis(degrees, localAxis);
        bone.bone.localRotation = NormalizeRotation(bone.rest * offset * Quaternion.Inverse(bone.rest) * bone.bone.localRotation);
    }

    void SemanticOffset(string n, float forward, float yaw, float lateral)
    {
        OffsetBone(n, SemanticAxis(n, 0), forward);
        OffsetBone(n, SemanticAxis(n, 1), yaw);
        OffsetBone(n, SemanticAxis(n, 2), lateral);
    }

    static void HandFingers(System.Action<string, float, float, float> p, string side, float curl)
    {
        string[] digits = { "fingerIndex", "fingerMiddle", "fingerRing", "fingerPinky" };
        float sign = side == "L" ? 1f : -1f;
        float amount = Mathf.Abs(curl);
        float spread = amount >= 40f ? 0f : 6f * sign;
        for (int d = 0; d < digits.Length; d++)
        {
            float fan = d == 0 ? spread * 0.35f : (d == 3 ? -spread * 0.35f : 0f);
            for (int j = 1; j <= 3; j++)
            {
                float mul = j == 1 ? 0.55f : (j == 2 ? 0.9f : 1.05f);
                p(digits[d] + side + "0" + j, amount * mul, fan, 0f);
            }
        }
        float thumb = amount * (amount >= 40f ? 0.78f : 0.7f);
        for (int j = 1; j <= 3; j++)
            p("fingerThumb" + side + "0" + j, thumb * (j == 1 ? 0.65f : 0.95f), 0f, 0f);
        p("hand" + side, amount * 0.12f, 0f, 0f);
    }

    float BurstEnvelope()
    {
        float t = Mathf.Clamp01(burstTime / 0.42f);
        return 1f - t * t * (3f - 2f * t);
    }

    float PumpAmount()
    {
        return 0.5f - 0.5f * Mathf.Cos(pumpPhase);
    }

    void ApplyFluidityPose()
    {
        string extension = ActiveExtension;
        if (extension != "" && JsrfPoses.TryGetValue(extension, out var data))
        {
            string[] core = {
                "hips", "spine", "spine1", "chest", "head",
                "thighL", "shinL", "footL", "toeL", "thighR", "shinR", "footR", "toeR",
                "armL", "forearmL", "armR", "forearmR"
            };
            foreach (string n in core)
                if (bones.TryGetValue(n, out var b) && b.bone != null) b.bone.localRotation = b.rest;

            bool mirror = (extension == "WALL_TRANSFER" || extension == "BILLBOARD_TRANSFER") && wallSideUnity < 0f;
            foreach (var kv in data.angles)
            {
                string n = kv.Key;
                Vector3 a = kv.Value;
                if (mirror)
                {
                    if (n.EndsWith("L", System.StringComparison.Ordinal)) n = n.Substring(0, n.Length - 1) + "R";
                    else if (n.EndsWith("R", System.StringComparison.Ordinal)) n = n.Substring(0, n.Length - 1) + "L";
                    a = new Vector3(a.x, -a.y, -a.z);
                }
                SemanticOffset(n, a.x, a.y, a.z);
            }
            HandFingers(Bend, "L", data.leftFingers);
            HandFingers(Bend, "R", data.rightFingers);

            if (extension == "PUMP")
            {
                float pump = PumpAmount();
                foreach (string side in new[] { "L", "R" })
                {
                    SemanticOffset("thigh" + side, 16f * pump, 0f, 0f);
                    SemanticOffset("shin" + side, -24f * pump, 0f, 0f);
                }
                SemanticOffset("spine", 8f * pump, 0f, 0f);
            }
            else if (extension == "BOOST_DASH" || extension == "AIR_BOOST")
            {
                float burst = BurstEnvelope();
                SemanticOffset("spine", 8f * burst, 0f, 0f);
                SemanticOffset("armL", -8f * burst, 0f, 5f * (1f - burst));
                SemanticOffset("armR", -8f * burst, 0f, -5f * (1f - burst));
            }
            else if (extension == "PRELOAD")
            {
                float t = Mathf.Clamp01(stateTime / 0.09f);
                SemanticOffset("spine", 5f * t * t * (3f - 2f * t), 0f, 0f);
            }
            else if (extension == "POLE_SPIRAL")
            {
                float coil = Mathf.Sin(stateTime * 7f);
                SemanticOffset("spine", 0f, 12f * coil, 0f);
                SemanticOffset("chest", 0f, 10f * coil, 0f);
            }
            else if (extension == "POLE_LAUNCH")
            {
                float t = Mathf.Clamp01(stateTime / 0.34f);
                SemanticOffset("chest", 0f, -24f * t * t * (3f - 2f * t), 0f);
            }
            else if (extension == "WALL_TRANSFER" || extension == "BILLBOARD_TRANSFER")
            {
                float t = Mathf.Clamp01(stateTime / 0.30f);
                SemanticOffset("chest", 6f * t * t * (3f - 2f * t), 0f, 0f);
            }
            else if (extension == "MANUAL" || extension == "MANUAL_TOE" || extension == "CESS_SLIDE" || extension == "VERT_STALL")
            {
                float balance = Mathf.Sin(Time.time * 2.4f * 1.8f);
                SemanticOffset("chest", 0f, 0f, 2.5f * balance);
                SemanticOffset("armL", 0f, 0f, 5f * balance);
                SemanticOffset("armR", 0f, 0f, 5f * balance);
            }
            if (extension == "PUMP" || extension == "BOOST_DASH" || extension == "AIR_BOOST" ||
                extension == "MANUAL" || extension == "MANUAL_TOE")
            {
                SemanticOffset("hips", 0f, 0f, carveLean * 5f);
                SemanticOffset("chest", 0f, 0f, carveLean * 5f);
                SemanticOffset("head", 0f, gazeSpring.value * 15f, -carveLean * 4f);
            }
        }
        else
        {
            ApplyBaseFluidity();
        }

        foreach (var kv in bones)
        {
            string n = kv.Key;
            if (!IsCloth(n) || kv.Value.bone == null) continue;
            int seg = n.EndsWith("02", System.StringComparison.Ordinal) ? 1 :
                      n.EndsWith("03", System.StringComparison.Ordinal) ? 2 :
                      n.EndsWith("04", System.StringComparison.Ordinal) ? 3 : 0;
            float amount = seg == 0 ? 0.65f : 0.22f;
            if (n.StartsWith("coatFront", System.StringComparison.Ordinal)) amount *= 0.65f;
            else if (n == "coatCollar01") amount = 0.12f;
            else if (n.StartsWith("hair", System.StringComparison.Ordinal)) amount = seg == 0 ? 0.30f : 0.18f;
            kv.Value.bone.localRotation = kv.Value.rest;
            // Negative cloth pitch trails backward; all panels share the same direction.
            SemanticOffset(n, clothChain[seg].value * amount, 0f, 0f);
            if (seg == 0 && n.StartsWith("coat", System.StringComparison.Ordinal) &&
                extension != "" && JsrfPoses.TryGetValue(extension, out var clothPose) &&
                clothPose.angles.TryGetValue("hips", out var clothHips))
                SemanticOffset(n, clothHips.x * 0.75f, 0f, 0f);
            Vector3 downToRight = Vector3.Cross(Vector3.down, rigRight).normalized;
            OffsetBone(n, downToRight, clothSideChain[seg].value * amount);
        }
    }

    void ApplyBaseFluidity()
    {
        float forward = 0f;
        float bank = 0f;
        bool locomotion = playing == "Stride" || playing == "Cruise" || playing == "Boost";
        switch (playing)
        {
            case "Stride":
                forward = 5f + 3f * Mathf.Clamp01(motionSpeed / 12f / 0.78f);
                bank = carveLean * 12f;
                break;
            case "Cruise": forward = 5f; bank = carveLean * 14f; break;
            case "Boost": forward = 8f; bank = carveLean * 10f; break;
            case "Air": forward = 2f; bank = carveLean * 5f; break;
            case "Land": forward = 3f; break;
            case "Wall": forward = 3f; bank = -wallSideUnity * 3f; break;
            case "Brake": forward = -3f; break;
        }
        if (IsGrind(playing))
        {
            forward = 4f;
            bank = Mathf.Sin(Time.time * 2.4f * 2.2f) * 2.5f;
        }
        float recovery = IsGround(playing) && playing != "Land" && playing != "Brake" ? landSpring.value : 0f;
        if (locomotion || playing == "Shuffle") forward += recovery * 6f;

        SemanticOffset("spine", forward * 0.45f, 0f, 0f);
        SemanticOffset("spine1", forward * 0.30f, 0f, 0f);
        SemanticOffset("chest", forward * 0.25f, 0f, 0f);

        float push = Mathf.Sin(mixamoTime * 2f * Mathf.PI);
        if (playing == "Stride")
        {
            float sway = push * 3f;
            SemanticOffset("hips", 0f, 0f, sway);
            SemanticOffset("chest", 0f, 0f, -sway * 0.6f);
        }
        SemanticOffset("hips", 0f, 0f, bank * 0.35f);
        SemanticOffset("spine", 0f, 0f, bank * 0.30f);
        SemanticOffset("chest", 0f, 0f, bank * 0.35f);

        if (playing != "Idle")
        {
            float look = gazeSpring.value;
            if (IsTrick(playing)) look *= 0.35f;
            if (playing == "Wall") look = -wallSideUnity * 0.45f;
            SemanticOffset("head", -forward * 0.55f, look * 20f, -bank * 0.45f);
        }

        foreach (string side in new[] { "L", "R" })
        {
            float thigh = 0f;
            float shin = 0f;
            if (playing == "Land")
            {
                thigh = side == "L" ? 4f : 6f;
                shin = thigh;
            }
            else if (recovery > 0.0001f)
            {
                thigh = 22f * recovery;
                shin = 32f * recovery;
            }
            if (locomotion)
            {
                thigh += 5f * Mathf.Abs(carveLean);
                shin += 8f * Mathf.Abs(carveLean);
            }
            if (playing == "Stride")
            {
                float glide = side == "L" ? Mathf.Max(push, 0f) : Mathf.Max(-push, 0f);
                shin += 5f * glide;
                SemanticOffset("forearm" + side, 6f * glide, 0f, 0f);
            }
            else if (playing == "Air")
            {
                float wave = Mathf.Sin(Time.time * 2.4f * 1.5f) * (side == "L" ? 1f : -1f);
                thigh += (side == "L" ? 6f : 4f) + 2f * wave;
                shin += (side == "L" ? 8f : 6f) + 2f * wave;
            }
            else if (playing == "Wall")
            {
                thigh += side == "L" ? 6f : 8f;
                shin += side == "L" ? 10f : 12f;
            }
            if (playing == "Stride" || playing == "Cruise")
            {
                float pulse = playing == "Stride" ? 0.5f - 0.5f * Mathf.Cos(mixamoTime * 4f * Mathf.PI) : PumpAmount();
                float amount = playing == "Stride" ? 1f : 0.55f;
                thigh += 4f * pulse * amount;
                shin += 6f * pulse * amount;
            }
            SemanticOffset("thigh" + side, thigh, 0f, 0f);
            SemanticOffset("shin" + side, -shin, 0f, 0f);

            if (locomotion || playing == "Brake" || playing == "Land")
            {
                float edge = carveLean * 14f;
                if (playing == "Brake") edge = side == "L" ? 16f : -16f;
                else if (playing == "Stride")
                {
                    if (side == "L") edge -= 8f * Mathf.Max(-push, 0f);
                    else edge += 8f * Mathf.Max(push, 0f);
                }
                // Roll both skates around the forward axis, matching the body's bank.
                Vector3 rollAxis = Vector3.Cross(Vector3.up, -rigRight).normalized;
                OffsetBone("foot" + side, rollAxis, Mathf.Clamp(edge, -22f, 22f));
            }
        }

        if (playing == "Stride" || playing == "Cruise")
        {
            float pulse = playing == "Stride" ? 0.5f - 0.5f * Mathf.Cos(mixamoTime * 4f * Mathf.PI) : PumpAmount();
            SemanticOffset("spine", 2.5f * pulse * (playing == "Stride" ? 1f : 0.55f), 0f, 0f);
        }
        if (playing == "Boost")
        {
            SemanticOffset("spine", 5f + 5f * BurstEnvelope(), 0f, 0f);
            SemanticOffset("chest", 4f, 0f, 0f);
        }
        if (IsGrind(playing))
        {
            float balance = Mathf.Sin(Time.time * 2.4f * 2.2f);
            SemanticOffset("forearmL", 18f + balance * 5f, 0f, 0f);
            SemanticOffset("forearmR", 18f - balance * 5f, 0f, 0f);
        }
        if (IsTrick(playing))
        {
            if (unityComboStep == 1) SemanticOffset("chest", 3f, 10f, 0f);
            else if (unityComboStep == 2) SemanticOffset("chest", -3f, -14f, 5f);
            else if (unityComboStep == 3)
            {
                SemanticOffset("spine", 8f, 0f, 0f);
                SemanticOffset("chest", 4f, 0f, -6f);
            }
        }
    }

    void ApplyHipFluidity(float w)
    {
        if (hipTransform == null) return;
        string extension = ActiveExtension;
        float drop = 0f;
        if (extension != "" && JsrfPoses.TryGetValue(extension, out var data))
        {
            drop = data.drop;
            if (extension == "PUMP") drop -= 0.045f * PumpAmount();
        }
        else
        {
            if (playing == "Land") drop = -0.14f;
            else if (playing == "Brake") drop = -0.08f;
            else if (playing == "Boost") drop = -0.16f;
            else if (playing == "Stride") drop = -0.03f;
            else if (playing == "Cruise") drop = -0.015f;
            if (playing == "Stride" || playing == "Cruise" || playing == "Boost")
                drop -= Mathf.Abs(carveLean) * 0.025f;
            if (IsGround(playing) && playing != "Land" && playing != "Brake")
                drop -= landSpring.value * 0.065f;
        }

        // Smooth the hip offset continuously, including automatic overlay changes.
        float dt = Mathf.Max(0f, Time.deltaTime);
        hipDrop = Mathf.Lerp(hipDrop, drop, 1f - Mathf.Exp(-dt / Mathf.Max(0.015f, TransitionDuration(playing, previousPlaying) * 0.35f)));
        if (fluidityRig == null) return;
        Vector3 rigOffset = Vector3.up * hipDrop + rigRight * weightShift;
        Vector3 worldOffset = fluidityRig.TransformVector(rigOffset);
        Vector3 localOffset = hipTransform.parent != null ? hipTransform.parent.InverseTransformVector(worldOffset) : worldOffset;
        hipTransform.localPosition = hipRest + localOffset;
    }

    float hipDrop;

}
