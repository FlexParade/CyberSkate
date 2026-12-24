using System;
using System.Collections.Generic;
using System.IO;
using GLTFast;
using UnityEngine;

// Separate Unity build. The Godot 4 project is not used by this scene.
public class SkateGame : MonoBehaviour
{
    static readonly string[] Riders = { "chrom", "blaze", "talia", "volt" };
    static readonly string[] Tricks =
    {
        "360", "540", "720", "900", "1080", "1260",
        "ABSTRACT 360", "BUDNIK MUTE", "CROSS ROCKET", "FLYING FISH",
        "KARATE", "LK", "METHOD", "MUTE", "NEAR MUTE", "ROCKET",
        "SAFETY MUTE", "SHIFTY", "STALEFISH", "STALE JUDO",
        "CORKSCREW", "BIO", "MISTY", "BACKFLIP", "FRONTFLIP"
    };

    class GrindSeg
    {
        public Vector3 a;
        public Vector3 b;
        public string label;
    }

    CharacterController body;
    Transform visual;
    SkatePose pose;
    GltfImport loaded;
    readonly List<GrindSeg> grinds = new List<GrindSeg>();

    int rider;
    float yaw;
    float speed;
    float vy;
    float trickT;
    float landT;
    int trickIndex;
    string trickName = "";
    string status = "Loading rider…";
    string diag = "flat";
    bool grounded = true;
    bool fakie;
    bool grinding;
    float grindBlend;
    Vector3 grindFrom;
    int grindIndex = -1;
    float grindAlong;
    int grindDir = 1;
    int stuckFrames;
    float steerYaw;
    float prevYaw;
    Vector3 lastFlat;

    const float Cruise = 12f;
    const float Boost = 18f;
    const float TurnFast = 540f;
    const float TurnSlow = 200f;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        if (FindObjectOfType<SkateGame>() != null) return;
        var go = new GameObject("SkateGame");
        go.AddComponent<SkateGame>();
    }

    void Awake()
    {
        RenderSettings.fog = true;
        RenderSettings.fogColor = new Color(0.04f, 0.02f, 0.08f);
        RenderSettings.fogMode = FogMode.ExponentialSquared;
        RenderSettings.fogDensity = 0.028f;
        Camera.main?.gameObject.SetActive(false);

        var camGo = new GameObject("FollowCamera");
        var cam = camGo.AddComponent<Camera>();
        cam.tag = "MainCamera";
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(0.05f, 0.03f, 0.1f);
        cam.fieldOfView = 62f;
        cam.nearClipPlane = 0.05f;
        cam.farClipPlane = 240f;
        cam.transform.position = new Vector3(0f, 2f, -4f);

        body = gameObject.AddComponent<CharacterController>();
        body.height = 1.7f;
        body.radius = 0.28f;
        body.center = new Vector3(0f, 0.9f, 0f);
        body.slopeLimit = 55f;
        body.stepOffset = 0.25f;
        body.skinWidth = 0.06f;
        body.minMoveDistance = 0f;
        transform.position = new Vector3(0f, 0.05f, 0f);

        visual = new GameObject("Visual").transform;
        visual.SetParent(transform, false);
        pose = visual.gameObject.AddComponent<SkatePose>();

        BuildArena();
        _ = LoadRider(0);
    }

    void BuildArena()
    {
        var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
        ground.name = "FlatGround";
        ground.transform.localScale = new Vector3(16f, 1f, 16f);
        Paint(ground, new Color(0.07f, 0.065f, 0.1f));

        for (int i = -5; i <= 5; i++)
        {
            var line = GameObject.CreatePrimitive(PrimitiveType.Cube);
            line.name = "Lane";
            line.transform.position = new Vector3(i * 8f, 0.015f, 0f);
            line.transform.localScale = new Vector3(0.12f, 0.02f, 90f);
            Paint(line, new Color(0.1f, 0.75f, 0.95f));
            Destroy(line.GetComponent<Collider>());
        }

        Ramp(new Vector3(0f, 0.35f, -22f), new Vector3(8f, 0.7f, 6f), -14f);
        Ramp(new Vector3(-20f, 0.55f, 8f), new Vector3(6f, 1.1f, 8f), 16f);
        Ramp(new Vector3(22f, 0.45f, 12f), new Vector3(7f, 0.9f, 5f), -10f);

        // Rails sit clear of the floor. The mesh is visual only so it cannot snag the capsule.
        AddRail(new Vector3(-8f, 0.95f, 12f), new Vector3(10f, 0.95f, 12f), new Color(0.45f, 0.9f, 1f), "rail");
        AddRail(new Vector3(-16f, 1.05f, -2f), new Vector3(-16f, 1.05f, 12f), new Color(0.45f, 0.9f, 1f), "rail");
        AddRail(new Vector3(6f, 0.85f, -8f), new Vector3(6f, 0.85f, 4f), new Color(1f, 0.75f, 0.3f), "rail");

        AddLightPole(new Vector3(14f, 0f, 4f), 4.2f);
        AddLightPole(new Vector3(-6f, 0f, -14f), -3.6f);
        AddBillboard(new Vector3(-10f, 0f, 18f), 6.5f, true);
        AddBillboard(new Vector3(16f, 0f, -16f), 5.5f, false);

        Glow(new Vector3(0f, 8f, -6f), new Color(0.55f, 0.3f, 1f), 10f);
        Glow(new Vector3(-12f, 5f, 8f), new Color(0f, 0.85f, 1f), 8f);
        Glow(new Vector3(14f, 6f, 4f), new Color(1f, 0.2f, 0.55f), 8f);
        var sun = new GameObject("Sun").AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.intensity = 0.7f;
        sun.color = new Color(0.8f, 0.75f, 0.95f);
        sun.transform.rotation = Quaternion.Euler(50f, -30f, 0f);
    }

    void AddRail(Vector3 a, Vector3 b, Color color, string label)
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        go.name = label;
        var mid = (a + b) * 0.5f;
        var span = b - a;
        go.transform.position = mid;
        go.transform.rotation = Quaternion.FromToRotation(Vector3.up, span.normalized);
        go.transform.localScale = new Vector3(0.1f, span.magnitude * 0.5f, 0.1f);
        Paint(go, color);
        Destroy(go.GetComponent<Collider>());
        grinds.Add(new GrindSeg { a = a, b = b, label = label });
    }

    void AddLightPole(Vector3 basePos, float arm)
    {
        var pole = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        pole.name = "LightPole";
        pole.transform.position = basePos + Vector3.up * 2.1f;
        pole.transform.localScale = new Vector3(0.18f, 2.1f, 0.18f);
        Paint(pole, new Color(0.15f, 0.16f, 0.2f));

        var lamp = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        var tip = basePos + new Vector3(arm, 3.15f, 0f);
        lamp.transform.position = tip;
        lamp.transform.localScale = Vector3.one * 0.45f;
        Paint(lamp, new Color(1f, 0.85f, 0.4f));
        Destroy(lamp.GetComponent<Collider>());
        var bulb = lamp.AddComponent<Light>();
        bulb.type = LightType.Point;
        bulb.range = 7f;
        bulb.intensity = 2.2f;
        bulb.color = new Color(1f, 0.8f, 0.35f);

        // The arm is the grind, held off the pole so the capsule does not embed.
        float sign = Mathf.Sign(arm);
        var a = basePos + new Vector3(sign * 0.55f, 1.15f, 0f);
        var b = basePos + new Vector3(arm, 1.15f, 0f);
        AddRail(a, b, new Color(1f, 0.55f, 0.15f), "pole");
    }

    void AddBillboard(Vector3 pos, float width, bool faceZ)
    {
        var board = GameObject.CreatePrimitive(PrimitiveType.Cube);
        board.name = "Billboard";
        board.transform.position = pos + Vector3.up * 1.15f;
        board.transform.localScale = faceZ
            ? new Vector3(width, 1.5f, 0.18f)
            : new Vector3(0.18f, 1.5f, width);
        Paint(board, new Color(0.08f, 0.05f, 0.16f));
        var face = board.GetComponent<Renderer>();
        if (face != null && face.material.HasProperty("_EmissionColor"))
        {
            face.material.EnableKeyword("_EMISSION");
            face.material.SetColor("_EmissionColor", new Color(0.9f, 0.15f, 0.55f) * 0.6f);
        }

        Vector3 along = faceZ ? Vector3.right : Vector3.forward;
        float half = width * 0.5f - 0.3f;
        var a = pos + Vector3.up * 1.95f - along * half;
        var b = pos + Vector3.up * 1.95f + along * half;
        AddRail(a, b, new Color(1f, 0.2f, 0.65f), "billboard");
    }

    static void Ramp(Vector3 pos, Vector3 scale, float pitch)
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
        go.name = "Ramp";
        go.transform.position = pos;
        go.transform.localScale = scale;
        go.transform.rotation = Quaternion.Euler(pitch, 0f, 0f);
        Paint(go, new Color(0.12f, 0.08f, 0.2f));
    }

    static void Paint(GameObject go, Color color)
    {
        var r = go.GetComponent<Renderer>();
        if (r == null) return;
        var shader = Shader.Find("Standard") ?? Shader.Find("Diffuse");
        r.material = new Material(shader);
        r.material.color = color;
        if (r.material.HasProperty("_EmissionColor"))
        {
            r.material.EnableKeyword("_EMISSION");
            r.material.SetColor("_EmissionColor", color * 0.35f);
        }
    }

    static void Glow(Vector3 pos, Color color, float range)
    {
        var l = new GameObject("Neon").AddComponent<Light>();
        l.type = LightType.Point;
        l.color = color;
        l.range = range;
        l.intensity = 3.2f;
        l.transform.position = pos;
    }

    async System.Threading.Tasks.Task LoadRider(int index)
    {
        rider = index;
        status = "Loading " + Riders[index] + "…";
        for (int i = visual.childCount - 1; i >= 0; i--)
            Destroy(visual.GetChild(i).gameObject);
        if (loaded != null)
        {
            loaded.Dispose();
            loaded = null;
        }
        pose.ready = false;

        string path = Path.Combine(Application.streamingAssetsPath, "characters", Riders[index] + ".glb");
        var gltf = new GltfImport();
        bool ok = await gltf.Load(new Uri(path).AbsoluteUri);
        if (!ok)
        {
            status = "Could not load " + path;
            return;
        }
        var holder = new GameObject(Riders[index]);
        holder.transform.SetParent(visual, false);
        ok = await gltf.InstantiateMainSceneAsync(holder.transform);
        loaded = gltf;
        if (!ok)
        {
            status = "Instantiated nothing for " + Riders[index];
            return;
        }
        foreach (var col in holder.GetComponentsInChildren<Collider>())
            col.enabled = false;
        var renderers = holder.GetComponentsInChildren<Renderer>();
        if (renderers.Length > 0)
        {
            var b = renderers[0].bounds;
            for (int i = 1; i < renderers.Length; i++) b.Encapsulate(renderers[i].bounds);
            if (b.size.y > 0.05f)
                holder.transform.localScale = Vector3.one * (1.75f / b.size.y);
            holder.transform.localPosition = new Vector3(0f, -b.min.y * holder.transform.localScale.y, 0f);
        }
        Colorize(holder, RiderColor(index));
        pose.Bind(holder.transform, RiderColor(index));
        status = pose.ready
            ? Riders[index].ToUpper() + "  ·  stick / WASD   space jump   shift boost   F trick   G grind   C fakie   1-4"
            : Riders[index] + " loaded, but the skeleton was not found";
    }

    static void Colorize(GameObject holder, Color accent)
    {
        foreach (var r in holder.GetComponentsInChildren<Renderer>(true))
        {
            var src = r.sharedMaterials;
            var built = new Material[src.Length];
            var shader = Shader.Find("Standard") ?? Shader.Find("Diffuse") ?? Shader.Find("Sprites/Default");
            for (int i = 0; i < src.Length; i++)
            {
                var mat = new Material(shader);
                Texture tex = FirstTexture(src[i]);
                if (tex != null)
                {
                    mat.mainTexture = tex;
                    mat.color = Color.white;
                }
                else
                {
                    mat.color = Color.Lerp(accent, Color.white, 0.25f);
                }
                if (mat.HasProperty("_EmissionColor"))
                {
                    mat.EnableKeyword("_EMISSION");
                    mat.SetColor("_EmissionColor", accent * (tex != null ? 0.18f : 0.45f));
                }
                if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", 0.35f);
                built[i] = mat;
            }
            if (built.Length == 0)
            {
                var mat = new Material(shader) { color = accent };
                r.material = mat;
            }
            else r.materials = built;
        }
    }

    static Texture FirstTexture(Material src)
    {
        if (src == null) return null;
        if (src.mainTexture != null) return src.mainTexture;
        string[] props = { "_BaseMap", "_BaseColorMap", "_MainTex", "_BaseColorTexture", "_EmissionMap" };
        for (int i = 0; i < props.Length; i++)
        {
            if (src.HasProperty(props[i]))
            {
                var tex = src.GetTexture(props[i]);
                if (tex != null) return tex;
            }
        }
        return null;
    }

    void Update()
    {
        for (int i = 0; i < Riders.Length; i++)
        {
            if (Input.GetKeyDown(KeyCode.Alpha1 + i))
                _ = LoadRider(i);
        }

        float dt = Mathf.Min(Time.deltaTime, 0.05f);
        ReadStick(out float sx, out float sy);
        bool stickHeld = sx * sx + sy * sy > 0.04f;
        // Freeze the camera heading while the stick is held so "toward the screen"
        // is a straight line, not a spin as the camera chases the turn.
        if (!stickHeld)
            steerYaw = Mathf.LerpAngle(steerYaw, yaw, 1f - Mathf.Exp(-8f * dt));
        bool boosting = (Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.JoystickButton5)) && stickHeld;
        bool jump = Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.JoystickButton0);
        bool trickBtn = Input.GetKeyDown(KeyCode.F) || Input.GetKeyDown(KeyCode.JoystickButton2);
        bool grindBtn = Input.GetKeyDown(KeyCode.G) || Input.GetKeyDown(KeyCode.JoystickButton1);
        fakie = Input.GetKey(KeyCode.C) || Input.GetKey(KeyCode.JoystickButton4);

        var basis = Quaternion.Euler(0f, steerYaw, 0f);
        Vector3 wish = basis * new Vector3(sx, 0f, sy);
        if (wish.sqrMagnitude > 1f) wish.Normalize();

        if (grinding) StepGrind(dt, jump, wish);
        else StepSkate(dt, wish, boosting, jump, grindBtn);

        if (trickBtn && trickT <= 0f && !grinding)
        {
            trickName = Tricks[trickIndex % Tricks.Length];
            trickIndex++;
            trickT = trickName.Contains("1080") || trickName.Contains("1260") ? 1.15f : 0.85f;
        }
        if (trickT > 0f) trickT -= dt;
        if (!grounded && !grinding) landT = 0.18f;
        else if (landT > 0f) landT -= dt;

        float spin = 0f;
        float pitch = 0f;
        if (trickT > 0.08f && !grounded && !grinding)
        {
            float u = Mathf.Clamp01(1f - trickT / 0.85f);
            if (trickName.Contains("BACK") || trickName == "BIO") pitch = -360f * u;
            else if (trickName == "FRONTFLIP") pitch = 360f * u;
            else
                spin = u * SpinOf(trickName);
        }
        // Imported rider already faces Unity +Z. Do not add 180 or they skate away from the way they look.
        visual.localRotation = Quaternion.Euler(pitch, yaw + spin, grinding ? 12f : 0f);

        DrivePose(dt, boosting, wish.sqrMagnitude > 0.04f);
        if (grounded || grinding) pose.SpinWheels(Mathf.Abs(speed), dt);
        FollowCamera();
    }

    void StepSkate(float dt, Vector3 wish, bool boosting, bool jump, bool grindBtn)
    {
        grounded = body.isGrounded;
        if (wish.sqrMagnitude > 0.04f)
        {
            float wishYaw = Mathf.Atan2(wish.x, wish.z) * Mathf.Rad2Deg;
            float rate = Mathf.Lerp(TurnFast, TurnSlow, Mathf.Clamp01(speed / Boost));
            yaw = Mathf.MoveTowardsAngle(yaw, wishYaw, rate * dt);
        }

        float target = 0f;
        if (wish.sqrMagnitude > 0.04f) target = boosting ? Boost : Cruise * Mathf.Clamp(wish.magnitude, 0.45f, 1f);
        float accel = wish.sqrMagnitude > 0.04f ? (boosting ? 22f : 14f) : 7f;
        speed = Mathf.MoveTowards(speed, target, accel * dt);

        if (grounded && vy < 0f) vy = -2f;
        if (jump && (grounded || grinding))
        {
            vy = 7.4f;
            grounded = false;
            grinding = false;
            body.enabled = true;
        }
        vy -= 20f * dt;
        if (vy < -30f) vy = -30f;

        Vector3 heading = wish.sqrMagnitude > 0.04f ? wish.normalized : (Quaternion.Euler(0f, yaw, 0f) * Vector3.forward);
        Vector3 before = transform.position;
        var flags = body.Move((heading * speed + Vector3.up * vy) * dt);
        if ((flags & CollisionFlags.Below) != 0) grounded = true;

        float moved = Vector3.Distance(new Vector3(before.x, 0f, before.z), new Vector3(transform.position.x, 0f, transform.position.z));
        if (wish.sqrMagnitude > 0.2f && speed > 3f && moved < speed * dt * 0.15f)
        {
            stuckFrames++;
            if (stuckFrames > 6)
            {
                body.Move(Vector3.up * 0.15f + heading * 0.05f);
                diag = "unstuck";
                stuckFrames = 0;
            }
        }
        else
        {
            stuckFrames = 0;
            if (!grinding) diag = grounded ? "flat" : "air";
        }

        bool near = ClosestGrind(out int idx, out float along, out float dist);
        bool magnet = grindBtn || (!grounded && vy < 4f);
        if (near && magnet && dist < 1.25f && speed > 2.5f)
            BeginGrind(idx, along);
        lastFlat = transform.position;
    }

    void BeginGrind(int idx, float along)
    {
        var seg = grinds[idx];
        var dir = (seg.b - seg.a).normalized;
        var facing = Quaternion.Euler(0f, yaw, 0f) * Vector3.forward;
        grindDir = Vector3.Dot(facing, dir) >= 0f ? 1 : -1;
        grindIndex = idx;
        grindAlong = along;
        grindBlend = 0f;
        grindFrom = transform.position;
        grinding = true;
        vy = 0f;
        grounded = false;
        body.enabled = false;
        diag = "snap " + seg.label;
        if (speed < 8f) speed = 8f;
    }

    void StepGrind(float dt, bool jump, Vector3 wish)
    {
        var seg = grinds[grindIndex];
        var span = seg.b - seg.a;
        float len = span.magnitude;
        var dir = span / len;
        if (wish.sqrMagnitude > 0.35f && Vector3.Dot(wish, dir * grindDir) < -0.45f)
            grindDir = -grindDir;

        speed = Mathf.MoveTowards(speed, Boost, 10f * dt);
        grindAlong += grindDir * speed * dt;
        grindBlend = Mathf.MoveTowards(grindBlend, 1f, dt / 0.1f);
        var on = seg.a + dir * Mathf.Clamp(grindAlong, 0f, len);
        transform.position = Vector3.Lerp(grindFrom, on, grindBlend);
        yaw = Mathf.MoveTowardsAngle(yaw, Mathf.Atan2(dir.x * grindDir, dir.z * grindDir) * Mathf.Rad2Deg, 720f * dt);
        diag = "grind " + seg.label;

        bool offEnd = grindAlong <= 0f || grindAlong >= len;
        if (jump || offEnd)
        {
            grinding = false;
            body.enabled = true;
            transform.position = on + Vector3.up * 0.08f;
            vy = jump ? 7.4f : 3.2f;
            diag = offEnd ? "launch" : "pop";
            grindIndex = -1;
        }
    }

    bool ClosestGrind(out int idx, out float along, out float dist)
    {
        idx = -1;
        along = 0f;
        dist = 99f;
        Vector3 p = transform.position;
        for (int i = 0; i < grinds.Count; i++)
        {
            var span = grinds[i].b - grinds[i].a;
            float len = span.magnitude;
            if (len < 0.2f) continue;
            var dir = span / len;
            float t = Mathf.Clamp(Vector3.Dot(p - grinds[i].a, dir), 0f, len);
            var q = grinds[i].a + dir * t;
            float d = Vector3.Distance(new Vector3(p.x, q.y, p.z), q);
            float dy = Mathf.Abs(p.y - q.y);
            if (d < dist && dy < 1.6f)
            {
                dist = d;
                idx = i;
                along = t;
            }
        }
        return idx >= 0 && dist < 1.35f;
    }

    void DrivePose(float dt, bool boosting, bool pushing)
    {
        if (!pose.ready) return;
        float dyaw = Mathf.DeltaAngle(prevYaw, yaw);
        prevYaw = yaw;
        pose.steer = Mathf.Clamp(dyaw / (160f * Mathf.Max(dt, 0.001f)), -1f, 1f);
        bool fast = boosting;
        if (trickT > 0f && !grinding) pose.Play(SkatePose.TrickClip(trickName));
        else if (grinding)
        {
            pose.Play("Grind");
            pose.Advance(dt, speed, false, fakie);
        }
        else if (landT > 0.02f && grounded) pose.Play("Land");
        else if (!grounded) pose.Play("Air");
        else if (speed > 7f && !pushing) pose.Play("Brake");
        else if (Mathf.Abs(pose.steer) > 0.85f && speed > 8f) pose.Play("Brake");
        else if (fast)
        {
            pose.Play("Boost");
            pose.Advance(dt, speed, true, fakie);
        }
        else if (speed > 8f && pushing)
        {
            pose.Play("Cruise");
            pose.Advance(dt, speed, false, fakie);
        }
        else if (speed > 0.8f)
        {
            pose.Play("Stride");
            pose.Advance(dt, speed, false, fakie);
        }
        else pose.Play("Idle");
    }

    static float SpinOf(string name)
    {
        if (name.Contains("1260")) return 1260f;
        if (name.Contains("1080")) return 1080f;
        if (name.Contains("900")) return 900f;
        if (name.Contains("720")) return 720f;
        if (name.Contains("540")) return 540f;
        return 360f;
    }

    static void ReadStick(out float x, out float y)
    {
        x = Input.GetAxis("Horizontal");
        y = Input.GetAxis("Vertical");
        if (Mathf.Abs(x) < 0.2f) x = 0f;
        if (Mathf.Abs(y) < 0.2f) y = 0f;
    }

    static Color RiderColor(int index)
    {
        switch (index)
        {
            case 1: return new Color(1f, 0.35f, 0.05f);
            case 2: return new Color(0.85f, 0.2f, 0.9f);
            case 3: return new Color(0.4f, 0.85f, 1f);
            default: return new Color(0.15f, 0.95f, 1f);
        }
    }

    void FollowCamera()
    {
        var cam = Camera.main;
        if (cam == null) return;
        var back = Quaternion.Euler(0f, yaw, 0f) * Vector3.back;
        var want = transform.position + Vector3.up * 1.45f + back * 3.6f;
        float k = 1f - Mathf.Exp(-7f * Time.deltaTime);
        cam.transform.position = Vector3.Lerp(cam.transform.position, want, k);
        cam.transform.LookAt(transform.position + Vector3.up * 1.05f);
    }

    void OnGUI()
    {
        var style = new GUIStyle(GUI.skin.label) { fontSize = 18, richText = true };
        style.normal.textColor = Color.white;
        string clip = pose.ready ? pose.Playing : "no clip";
        string trick = trickT > 0f ? "\n<b>" + trickName + "</b>" : "";
        string back = fakie ? "  ·  backwards motion" : "";
        GUI.Label(new Rect(24, 18, 980, 160),
            status + "\n" + clip + "  ·  " + diag + back + trick + "\n" +
            (Mathf.RoundToInt(speed * 10f) / 10f) + " m/s", style);
    }
}
