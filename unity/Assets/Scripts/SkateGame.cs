using System;
using System.Collections.Generic;
using System.Collections;
using System.IO;
using UnityEngine.Networking;
using GLTFast;
using UnityEngine;

// Separate Unity build. The Godot 4 project is not used by this scene.
public class SkateGame : MonoBehaviour
{
    // Core 4 roller-skate riders (Chrom, Blaze, Talia, Volt) + dynamically discovered incoming full-quality GLBs.
    static readonly string[] CoreRiders = { "chrom", "blaze", "talia", "volt" };
    readonly List<string> riders = new List<string>(CoreRiders);

    struct AlphaTrack
    {
        public string file;
        public string title;
        public AlphaTrack(string f, string t) { file = f; title = t; }
    }

    static readonly AlphaTrack[] AlphaPlaylist =
    {
        new AlphaTrack("alpha_01_all_i_need_is_one_night.ogg", "All I Need Is One Night"),
        new AlphaTrack("alpha_02_untitled.ogg", "Untitled Track"),
        new AlphaTrack("alpha_03_iceman.ogg", "Iceman"),
        new AlphaTrack("alpha_04_spankin.ogg", "Spankin"),
    };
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

    class WallSeg
    {
        public Vector3 a;
        public Vector3 b;
        public string label;
    }

    class PoleSeg
    {
        public Vector3 pos;
        public float top;
    }

    CharacterController body;
    Transform visual;
    SkatePose pose;
    GltfImport loaded;
    readonly List<GrindSeg> grinds = new List<GrindSeg>();
    readonly List<WallSeg> walls = new List<WallSeg>();
    readonly List<PoleSeg> poles = new List<PoleSeg>();
    readonly List<Vector3> canSpots = new List<Vector3>();
    readonly List<bool> canTaken = new List<bool>();
    readonly List<GameObject> canObjects = new List<GameObject>();

    static readonly string[] GrindFwd = { "Soul", "Makio", "Frontslide", "Unity", "Torque" };
    static readonly string[] GrindBack = { "AcidSoul", "Mistrial", "Backslide", "Royal", "AllyOop" };
    static readonly string[] AirAll =
    {
        "360", "540", "720", "900", "1080", "1260",
        "Abstract", "Mute", "Safety", "Rocket", "CrossRocket", "Method",
        "Fish", "Karate", "LK", "Stale", "Shifty", "Bio",
        "Corkscrew", "Backflip", "Frontflip", "Misty"
    };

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
    int cans = 40;
    float boostLeft;
    bool shuffle;
    bool backwards;
    bool quickTurn;
    float quickLeft;
    float lastJumpTime = -1f;
    bool jumpHolding;
    float jumpHold;
    float coyote;
    float jumpBuffer;
    int comboScore;
    int comboCount;
    int totalScore;
    float comboTimer;
    bool comboLock;
    int airSlot;
    int grindSlot = 1;
    int grindStep;
    string surfacePose = "Soul";
    bool wallriding;
    int wallIndex = -1;
    float wallAlong;
    int wallDir = 1;
    float wallBlend;
    Vector3 wallFrom;
    bool poling;
    int poleIndex = -1;
    float poleY;
    float poleAge;
    Vector3 poleFrom;
    bool inPipe;
    float pipePhase;
    bool handplant;
    float handLeft;
    Vector3 pipeCenter;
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
    AudioSource musicSource;
    AudioSource rollSource;
    AudioSource sfxSource;
    AudioClip landClip;
    readonly List<string> availableTracks = new List<string>();
    readonly List<string> availableTrackTitles = new List<string>();
    int trackIndex = -1;
    bool radioMuted;
    string currentTrackTitle = "";
    bool wasAirborne;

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

        DiscoverExtraCharacterGlbs();
        SetupAlphaAudio();
        BuildArena();
        _ = LoadRider(0);
        SkateAudio.EnsureInstance();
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
        AddWall(new Vector3(-24f, 1.35f, -8f), new Vector3(-24f, 1.35f, 8f));
        AddWall(new Vector3(26f, 1.45f, -2f), new Vector3(26f, 1.45f, 12f));
        AddPole(new Vector3(9f, 0f, 18f), 6.2f);
        AddPole(new Vector3(-14f, 0f, 4f), 5.4f);
        pipeCenter = new Vector3(0f, 0f, -36f);
        BuildHalfpipe(pipeCenter);
        AddCan(new Vector3(4f, 0.45f, 5f));
        AddCan(new Vector3(-5f, 0.45f, -8f));
        AddCan(new Vector3(12f, 0.45f, -4f));
        AddCan(new Vector3(0f, 0.45f, 20f));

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

    void AddWall(Vector3 a, Vector3 b)
    {
        var mid = (a + b) * 0.5f;
        var span = b - a;
        var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
        go.name = "Wall";
        go.transform.position = new Vector3(mid.x, 1.6f, mid.z);
        go.transform.rotation = Quaternion.LookRotation(span.sqrMagnitude > 0.01f ? span : Vector3.forward, Vector3.up);
        go.transform.localScale = new Vector3(0.35f, 3.2f, span.magnitude);
        Paint(go, new Color(0.12f, 0.1f, 0.18f));
        walls.Add(new WallSeg { a = a, b = b, label = "wall" });
    }

    void AddPole(Vector3 pos, float height)
    {
        var pole = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        pole.name = "PhonePole";
        pole.transform.position = pos + Vector3.up * (height * 0.5f);
        pole.transform.localScale = new Vector3(0.16f, height * 0.5f, 0.16f);
        Paint(pole, new Color(0.2f, 0.22f, 0.28f));
        poles.Add(new PoleSeg { pos = pos, top = height });
    }

    void BuildHalfpipe(Vector3 center)
    {
        var floor = GameObject.CreatePrimitive(PrimitiveType.Cube);
        floor.name = "Halfpipe";
        floor.transform.position = center + Vector3.up * 0.08f;
        floor.transform.localScale = new Vector3(8f, 0.16f, 12f);
        Paint(floor, new Color(0.1f, 0.08f, 0.16f));
        Quarter(center + new Vector3(0f, 1.1f, 5.2f), -28f);
        Quarter(center + new Vector3(0f, 1.1f, -5.2f), 28f);
    }

    static void Quarter(Vector3 pos, float pitch)
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
        go.name = "Quarter";
        go.transform.position = pos;
        go.transform.localScale = new Vector3(8f, 0.35f, 3.2f);
        go.transform.rotation = Quaternion.Euler(pitch, 0f, 0f);
        Paint(go, new Color(0.16f, 0.1f, 0.24f));
    }

    void AddCan(Vector3 pos)
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        go.name = "Cans";
        go.transform.position = pos;
        go.transform.localScale = Vector3.one * 0.45f;
        Destroy(go.GetComponent<Collider>());
        Paint(go, new Color(0.2f, 1f, 0.45f));
        canSpots.Add(pos);
        canTaken.Add(false);
        canObjects.Add(go);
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
        status = "Loading " + riders[index] + "…";
        for (int i = visual.childCount - 1; i >= 0; i--)
            Destroy(visual.GetChild(i).gameObject);
        if (loaded != null)
        {
            loaded.Dispose();
            loaded = null;
        }
        pose.ready = false;

        string path = Path.Combine(Application.streamingAssetsPath, "characters", riders[index] + ".glb");
        var gltf = new GltfImport();
        bool ok = await gltf.Load(new Uri(path).AbsoluteUri);
        if (!ok)
        {
            status = "Could not load " + path;
            return;
        }
        var holder = new GameObject(riders[index]);
        holder.transform.SetParent(visual, false);
        ok = await gltf.InstantiateMainSceneAsync(holder.transform);
        loaded = gltf;
        if (!ok)
        {
            status = "Instantiated nothing for " + riders[index];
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
            ? riders[index].ToUpper() + "  ·  A jump  B boost  X trick  Y back/180  V shuffle  stick steer  1-4"
            : riders[index] + " loaded, but the skeleton was not found";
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
        for (int i = 0; i < Math.Min(riders.Count, 9); i++)
        {
            if (Input.GetKeyDown(KeyCode.Alpha1 + i))
                _ = LoadRider(i);
        }
        if (Input.GetKeyDown(KeyCode.JoystickButton4))
            _ = LoadRider((rider - 1 + riders.Count) % riders.Count);
        else if (Input.GetKeyDown(KeyCode.JoystickButton5))
            _ = LoadRider((rider + 1) % riders.Count);

        if (Input.GetKeyDown(KeyCode.RightBracket) || Input.GetKeyDown(KeyCode.N))
            CycleRadioTrack(1);
        else if (Input.GetKeyDown(KeyCode.LeftBracket))
            CycleRadioTrack(-1);
        else if (Input.GetKeyDown(KeyCode.M))
            ToggleRadioMute();

        float dt = Mathf.Min(Time.deltaTime, 0.05f);
        ReadStick(out float sx, out float sy);
        bool stickHeld = sx * sx + sy * sy > 0.04f;
        // Freeze the camera heading while the stick is held so "toward the screen"
        // is a straight line, not a spin as the camera chases the turn.
        if (!stickHeld)
            steerYaw = Mathf.LerpAngle(steerYaw, yaw, 1f - Mathf.Exp(-8f * dt));
        var basis = Quaternion.Euler(0f, steerYaw, 0f);
        Vector3 wish = basis * new Vector3(sx, 0f, sy);
        if (wish.sqrMagnitude > 1f) wish.Normalize();
        bool boostBtn = Input.GetKeyDown(KeyCode.LeftShift) || Input.GetKeyDown(KeyCode.JoystickButton1);
        bool jumpDown = Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.JoystickButton0);
        bool jumpUp = Input.GetKeyUp(KeyCode.Space) || Input.GetKeyUp(KeyCode.JoystickButton0);
        bool trickX = Input.GetKeyDown(KeyCode.F) || Input.GetKeyDown(KeyCode.JoystickButton2);
        bool trickY = Input.GetKeyDown(KeyCode.Y) || Input.GetKeyDown(KeyCode.JoystickButton3);
        shuffle = (Input.GetKey(KeyCode.V) || Input.GetKey(KeyCode.LeftControl) || Input.GetKey(KeyCode.JoystickButton8))
            && grounded && !grinding && !wallriding && !poling && !inPipe && boostLeft <= 0f;
        if (jumpDown) lastJumpTime = Time.time;
        if (boostLeft > 0f) boostLeft -= dt;

        if (boostBtn && boostLeft <= 0f && cans >= 10 && grounded && !grinding && !wallriding && !poling && !inPipe)
        {
            cans -= 10;
            boostLeft = 1.15f;
            if (speed < Boost) speed = Boost;
            diag = "boost dash";
        }
        if (trickY && grounded && !grinding && !wallriding && !poling && !inPipe && !quickTurn)
        {
            backwards = !backwards;
            diag = backwards ? "backwards" : "forward";
        }
        if (grounded && !grinding && !quickTurn && wish.sqrMagnitude > 0.45f && speed > 5f)
        {
            float wishYaw = Mathf.Atan2(wish.x, wish.z) * Mathf.Rad2Deg;
            if (Mathf.Abs(Mathf.DeltaAngle(yaw, wishYaw)) > 75f)
            {
                quickTurn = true;
                quickLeft = 0.22f;
                diag = "quick turn";
            }
        }
        if (quickTurn)
        {
            quickLeft -= dt;
            if (wish.sqrMagnitude > 0.2f)
            {
                float wishYaw = Mathf.Atan2(wish.x, wish.z) * Mathf.Rad2Deg;
                yaw = Mathf.MoveTowardsAngle(yaw, wishYaw, 900f * dt);
                var face = Quaternion.Euler(0f, yaw, 0f) * Vector3.forward;
                if (Vector3.Dot(wish.normalized, face) > 0.65f)
                {
                    quickTurn = false;
                    diag = "turn cancel";
                }
            }
            if (quickLeft <= 0f) quickTurn = false;
        }

        if (handplant) StepHand(dt);
        else if (inPipe) StepPipe(dt, jumpDown, trickX);
        else if (poling) StepPole(dt, jumpDown);
        else if (wallriding) StepWall(dt, jumpDown, wish);
        else if (grinding) StepGrind(dt, jumpDown, wish);
        else StepSkate(dt, wish, jumpDown, jumpUp);

        if ((trickX || trickY) && !handplant) DoTrick(trickX, trickY);
        if (trickT > 0f) trickT -= dt;
        if (grounded && !grinding && !wallriding && !poling && !inPipe)
        {
            comboLock = false;
            if (comboTimer > 0f)
            {
                comboTimer -= dt;
                if (comboTimer <= 0f && comboScore > 0)
                {
                    totalScore += comboScore;
                    comboScore = 0;
                    comboCount = 0;
                }
            }
            if (landT > 0f) landT -= dt;
        }
        else if (!grounded && !grinding && !wallriding && !poling) landT = 0.18f;

        float spin = 0f;
        float pitch = 0f;
        if (trickT > 0.08f && !grounded && !grinding && !wallriding && !poling)
        {
            float u = Mathf.Clamp01(1f - trickT / 0.85f);
            if (trickName.Contains("BACK") || trickName.Contains("CORK")) pitch = -360f * u;
            else if (trickName.Contains("FRONT")) pitch = 360f * u;
            else if (trickName.Contains("BIO")) pitch = -180f * u;
            else spin = u * SpinOf(trickName);
        }
        float faceOff = backwards ? 180f : 0f;
        float ridePitch = wallriding ? 68f : 0f;
        float rideRoll = poling ? 75f : 0f;
        visual.localRotation = Quaternion.Euler(pitch + ridePitch, yaw + faceOff + spin, rideRoll);

        fakie = backwards;
        DrivePose(dt, wish.sqrMagnitude > 0.04f);
        if (grounded || grinding || wallriding) pose.SpinWheels(Mathf.Abs(speed), dt);
        UpdateAlphaAudio();
        FollowCamera();
    }

    void StepSkate(float dt, Vector3 wish, bool jumpDown, bool jumpUp)
    {
        grounded = body.isGrounded;
        if (!quickTurn && wish.sqrMagnitude > 0.04f && !shuffle)
        {
            float wishYaw = Mathf.Atan2(wish.x, wish.z) * Mathf.Rad2Deg;
            float rate = Mathf.Lerp(TurnFast, TurnSlow, Mathf.Clamp01(speed / Boost));
            yaw = Mathf.MoveTowardsAngle(yaw, wishYaw, rate * dt);
        }

        float target = 0f;
        float accel = 7f;
        if (boostLeft > 0f)
        {
            target = Boost;
            accel = 28f;
        }
        else if (shuffle)
        {
            target = 0f;
            accel = 3.2f;
            diag = "shuffle";
        }
        else if (wish.sqrMagnitude > 0.04f)
        {
            target = Cruise * Mathf.Clamp(wish.magnitude, 0.45f, 1f);
            accel = 14f;
        }
        speed = Mathf.MoveTowards(speed, target, accel * dt);

        if (grounded) coyote = 0.12f;
        else coyote = Mathf.Max(0f, coyote - dt);
        if (jumpDown) jumpBuffer = 0.14f;
        else jumpBuffer = Mathf.Max(0f, jumpBuffer - dt);
        if (jumpDown && coyote > 0f) { jumpHolding = true; jumpHold = 0f; }
        if (jumpHolding && coyote > 0f)
        {
            jumpHold += dt;
            if (jumpUp || jumpHold >= 0.22f)
            {
                vy = jumpHold < 0.12f ? 5.6f : 9.2f;
                grounded = false;
                coyote = 0f;
                jumpHolding = false;
                jumpBuffer = 0f;
                diag = jumpHold < 0.12f ? "short hop" : "long hop";
            }
        }
        if (grounded && vy < 0f) vy = -2f;
        vy -= 20f * dt;
        if (vy < -30f) vy = -30f;

        Vector3 heading = boostLeft > 0f || shuffle || wish.sqrMagnitude < 0.04f
            ? Quaternion.Euler(0f, yaw, 0f) * Vector3.forward
            : wish.normalized;
        Vector3 before = transform.position;
        var flags = body.Move((heading * speed + Vector3.up * vy) * dt);
        if ((flags & CollisionFlags.Below) != 0) grounded = true;

        float moved = Vector3.Distance(new Vector3(before.x, 0f, before.z), new Vector3(transform.position.x, 0f, transform.position.z));
        if (wish.sqrMagnitude > 0.2f && speed > 3f && moved < speed * dt * 0.15f && !shuffle)
        {
            stuckFrames++;
            if (stuckFrames > 6)
            {
                body.Move(Vector3.up * 0.15f + heading * 0.05f);
                diag = "unstuck";
                stuckFrames = 0;
            }
        }
        else if (!shuffle && boostLeft <= 0f && grounded) diag = "skate";
        else if (!grounded && boostLeft <= 0f) diag = "air";

        if (!grounded && vy < 3f && speed > 2.5f)
        {
            if (ClosestGrind(out int gi, out float galong, out float gd) && gd < 1.15f)
                BeginGrind(gi, galong);
            else if (ClosestWall(out int wi, out float walong, out float wd) && wd < 0.85f)
                BeginWall(wi, walong);
            else if (ClosestPole(out int pi, out float pd) && pd < 0.8f)
                BeginPole(pi);
        }
        Vector3 pipeDelta = new Vector3(transform.position.x - pipeCenter.x, 0f, transform.position.z - pipeCenter.z);
        if (grounded && pipeDelta.magnitude < 5.5f && (Input.GetKey(KeyCode.V) || Input.GetKey(KeyCode.JoystickButton8)))
            BeginPipe();
        for (int i = 0; i < canSpots.Count; i++)
        {
            if (canTaken[i]) continue;
            if (Vector3.Distance(transform.position, canSpots[i]) < 1.1f)
            {
                canTaken[i] = true;
                cans += 10;
                if (canObjects[i] != null) canObjects[i].SetActive(false);
                diag = "cans";
            }
        }
        lastFlat = transform.position;
    }

    void BeginGrind(int idx, float along)
    {
        var seg = grinds[idx];
        var dir = (seg.b - seg.a).normalized;
        var facing = Quaternion.Euler(0f, yaw, 0f) * Vector3.forward;
        if (Time.time - lastJumpTime < 0.08f)
        {
            speed = Mathf.Max(speed * 1.35f, 20f);
            vy = 6.2f;
            diag = "frame boost";
            return;
        }
        grindSlot = grindSlot == 1 ? 2 : 1;
        surfacePose = grindSlot == 1
            ? (backwards ? "AcidSoul" : "Soul")
            : (backwards ? "Backslide" : "Torque");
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

        float cap = boostLeft > 0f ? 22f : 16f;
        speed = Mathf.MoveTowards(speed, cap, 10f * dt);
        grindAlong += grindDir * speed * dt;
        grindBlend = Mathf.MoveTowards(grindBlend, 1f, dt / 0.1f);
        var on = seg.a + dir * Mathf.Clamp(grindAlong, 0f, len);
        transform.position = Vector3.Lerp(grindFrom, on, grindBlend);
        yaw = Mathf.MoveTowardsAngle(yaw, Mathf.Atan2(dir.x * grindDir, dir.z * grindDir) * Mathf.Rad2Deg, 720f * dt);
        diag = "grind " + surfacePose;

        bool offEnd = grindAlong <= 0.05f || grindAlong >= len - 0.05f;
        if (jump || offEnd)
        {
            bool kiss = offEnd && !jump;
            grinding = false;
            body.enabled = true;
            transform.position = on + Vector3.up * 0.08f;
            if (kiss)
            {
                speed = Mathf.Max(speed, 20f);
                vy = 5.5f;
                diag = "kiss";
            }
            else
            {
                vy = 7.4f;
                diag = "pop";
            }
            grindIndex = -1;
        }
    }

    void BeginWall(int idx, float along)
    {
        if (Time.time - lastJumpTime < 0.08f)
        {
            speed = Mathf.Max(speed * 1.35f, 20f);
            vy = 6.2f;
            diag = "frame boost";
            return;
        }
        var seg = walls[idx];
        var dir = (seg.b - seg.a).normalized;
        var facing = Quaternion.Euler(0f, yaw, 0f) * Vector3.forward;
        wallDir = Vector3.Dot(facing, dir) >= 0f ? 1 : -1;
        wallIndex = idx;
        wallAlong = along;
        wallBlend = 0f;
        wallFrom = transform.position;
        wallriding = true;
        vy = 0f;
        grounded = false;
        body.enabled = false;
        diag = "wallride";
        if (speed < 8f) speed = 8f;
    }

    void StepWall(float dt, bool jump, Vector3 wish)
    {
        var seg = walls[wallIndex];
        var span = seg.b - seg.a;
        float len = span.magnitude;
        var dir = span / len;
        if (wish.sqrMagnitude > 0.35f && Vector3.Dot(wish, dir * wallDir) < -0.4f)
            wallDir = -wallDir;
        speed = Mathf.MoveTowards(speed, 15f, 8f * dt);
        wallAlong += wallDir * speed * dt;
        wallBlend = Mathf.MoveTowards(wallBlend, 1f, dt / 0.1f);
        var on = seg.a + dir * Mathf.Clamp(wallAlong, 0f, len);
        transform.position = Vector3.Lerp(wallFrom, on, wallBlend);
        yaw = Mathf.MoveTowardsAngle(yaw, Mathf.Atan2(dir.x * wallDir, dir.z * wallDir) * Mathf.Rad2Deg, 720f * dt);
        bool offEnd = wallAlong <= 0.05f || wallAlong >= len - 0.05f;
        if (jump || offEnd)
        {
            bool kiss = offEnd && !jump;
            wallriding = false;
            body.enabled = true;
            transform.position = on + Vector3.up * 0.1f;
            speed = kiss ? Mathf.Max(speed, 20f) : speed;
            vy = kiss ? 5.5f : 7f;
            diag = kiss ? "kiss wall" : "wall pop";
            wallIndex = -1;
        }
    }

    void BeginPole(int idx)
    {
        poleIndex = idx;
        poleY = transform.position.y;
        poleAge = 0f;
        poleFrom = transform.position;
        poling = true;
        vy = 0f;
        grounded = false;
        body.enabled = false;
        diag = "pole";
        if (speed < 8f) speed = 8f;
    }

    void StepPole(float dt, bool jump)
    {
        var pole = poles[poleIndex];
        poleAge += dt;
        poleY += Mathf.Max(speed, 8f) * 0.5f * dt;
        var on = pole.pos + Vector3.up * Mathf.Min(poleY, pole.top);
        transform.position = Vector3.Lerp(poleFrom, on, Mathf.Clamp01(poleAge / 0.12f));
        if (jump && poleAge < 0.12f)
        {
            poling = false;
            body.enabled = true;
            vy = 8f;
            diag = "pole cancel";
            poleIndex = -1;
            return;
        }
        if (jump || poleY >= pole.top)
        {
            poling = false;
            body.enabled = true;
            transform.position = on + Vector3.up * 0.1f;
            vy = 7f;
            diag = "pole pop";
            poleIndex = -1;
        }
    }

    void BeginPipe()
    {
        inPipe = true;
        pipePhase = 0.4f;
        body.enabled = false;
        vy = 0f;
        diag = "halfpipe";
        if (speed < 10f) speed = 10f;
    }

    void StepPipe(float dt, bool jump, bool trickX)
    {
        pipePhase += dt * Mathf.Max(speed, 8f) * 0.22f;
        float s = Mathf.Sin(pipePhase);
        float y = s * s * 3.5f;
        float z = pipeCenter.z + s * 5.4f;
        transform.position = new Vector3(pipeCenter.x, y, z);
        yaw = s >= 0f ? 0f : 180f;
        bool lip = Mathf.Abs(s) > 0.9f;
        if (lip && trickX)
        {
            inPipe = false;
            handplant = true;
            handLeft = 0.4f;
            diag = "handplant";
            return;
        }
        if (lip && jump)
        {
            inPipe = false;
            body.enabled = true;
            vy = 9f;
            diag = "pipe air";
        }
    }

    void StepHand(float dt)
    {
        handLeft -= dt;
        transform.position = pipeCenter + new Vector3(0f, 3.4f, 5.2f);
        if (handLeft <= 0f)
        {
            handplant = false;
            body.enabled = true;
            vy = 12f;
            speed = Mathf.Max(speed, 16f);
            diag = "super air";
        }
    }

    bool ClosestWall(out int idx, out float along, out float dist)
    {
        idx = -1;
        along = 0f;
        dist = 99f;
        Vector3 p = transform.position;
        for (int i = 0; i < walls.Count; i++)
        {
            var span = walls[i].b - walls[i].a;
            float len = span.magnitude;
            var dir = span / len;
            float t = Mathf.Clamp(Vector3.Dot(p - walls[i].a, dir), 0f, len);
            var q = walls[i].a + dir * t;
            float d = Vector3.Distance(new Vector3(p.x, 0f, p.z), new Vector3(q.x, 0f, q.z));
            if (d < dist && Mathf.Abs(p.y - q.y) < 2.2f)
            {
                dist = d;
                idx = i;
                along = t;
            }
        }
        return idx >= 0;
    }

    bool ClosestPole(out int idx, out float dist)
    {
        idx = -1;
        dist = 99f;
        for (int i = 0; i < poles.Count; i++)
        {
            float d = Vector3.Distance(new Vector3(transform.position.x, 0f, transform.position.z), new Vector3(poles[i].pos.x, 0f, poles[i].pos.z));
            if (d < dist && transform.position.y < poles[i].top)
            {
                dist = d;
                idx = i;
            }
        }
        return idx >= 0;
    }

    void DoTrick(bool x, bool y)
    {
        if (grinding || wallriding)
        {
            var table = backwards ? GrindBack : GrindFwd;
            grindStep = (grindStep + 1) % table.Length;
            if (y)
            {
                backwards = !backwards;
                yaw += 180f;
                table = backwards ? GrindBack : GrindFwd;
            }
            surfacePose = table[grindStep];
            trickName = surfacePose;
            trickT = y ? 0.7f : 0.38f;
            diag = trickName;
            return;
        }
        if (grounded || poling || inPipe || handplant) return;
        if (comboLock)
        {
            diag = "combo locked";
            return;
        }
        if (trickT > 0.2f)
        {
            comboLock = true;
            diag = "combo fail";
            return;
        }
        trickName = AirAll[airSlot % AirAll.Length];
        if (y && !trickName.Contains("180")) trickName += " 180";
        trickT = y ? 0.9f : 0.55f;
        int pts = 200 + airSlot * 40;
        comboCount += 1;
        comboScore += pts * comboCount;
        comboTimer = 3.2f;
        if (y) backwards = !backwards;
        airSlot = (airSlot + 1) % AirAll.Length;
        diag = trickName;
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

    void DrivePose(float dt, bool pushing)
    {
        if (!pose.ready) return;
        float dyaw = Mathf.DeltaAngle(prevYaw, yaw);
        prevYaw = yaw;
        pose.steer = Mathf.Clamp(dyaw / (160f * Mathf.Max(dt, 0.001f)), -1f, 1f);
        if (handplant) pose.Play("Handplant");
        else if (trickT > 0f && !grinding && !wallriding) pose.Play(SkatePose.TrickClip(trickName));
        else if (poling) pose.Play("Pole");
        else if (wallriding) pose.Play("Wall");
        else if (inPipe) pose.Play("Air");
        else if (grinding)
        {
            pose.Play(surfacePose);
            pose.Advance(dt, speed, false, backwards);
        }
        else if (landT > 0.02f && grounded) pose.Play("Land");
        else if (!grounded) pose.Play("Air");
        else if (quickTurn) pose.Play("Brake");
        else if (shuffle)
        {
            pose.Play("Shuffle");
            pose.Advance(dt, speed, false, backwards);
        }
        else if (boostLeft > 0f)
        {
            pose.Play("Boost");
            pose.Advance(dt, speed, true, backwards);
        }
        else if (speed > 7f && !pushing) pose.Play("Brake");
        else if (speed > 8f && pushing)
        {
            pose.Play("Cruise");
            pose.Advance(dt, speed, false, backwards);
        }
        else if (speed > 0.8f)
        {
            pose.Play("Stride");
            pose.Advance(dt, speed, false, backwards);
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
        if (name.Contains("180")) return 180f;
        if (name.Contains("BACK") || name.Contains("FRONT") || name.Contains("CORK") || name.Contains("BIO")) return 0f;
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
            case 0: return new Color(0.15f, 0.95f, 1f);
            case 1: return new Color(1f, 0.35f, 0.05f);
            case 2: return new Color(0.85f, 0.2f, 0.9f);
            case 3: return new Color(0.4f, 0.85f, 1f);
            case 4: return new Color(0.2f, 1f, 0.55f);
            case 5: return new Color(1f, 0.25f, 0.65f);
            default: return Color.HSVToRGB((index * 0.23f) % 1f, 0.82f, 1f);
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
        string back = backwards ? "  ·  backwards" : "";
        string lockNote = comboLock ? "  ·  combo locked" : "";
        string radio = !string.IsNullOrEmpty(currentTrackTitle)
            ? "   ♪ " + currentTrackTitle + (radioMuted ? " [MUTE]" : "")
            : "";
        GUI.Label(new Rect(24, 18, 1200, 180),
            status + "\n" + clip + "  ·  " + diag + back + lockNote + trick + "\n" +
            (Mathf.RoundToInt(speed * 10f) / 10f) + " m/s   cans " + cans +
            "   combo " + comboScore + "   score " + totalScore + radio, style);
    }

    void DiscoverExtraCharacterGlbs()
    {
        string charDir = Path.Combine(Application.streamingAssetsPath, "characters");
        if (!Directory.Exists(charDir)) return;
        string[] files = Directory.GetFiles(charDir, "*.glb");
        Array.Sort(files, StringComparer.OrdinalIgnoreCase);
        for (int i = 0; i < files.Length; i++)
        {
            string id = Path.GetFileNameWithoutExtension(files[i]).ToLowerInvariant();
            if (!riders.Contains(id))
                riders.Add(id);
        }
    }

    void SetupAlphaAudio()
    {
        if (FindObjectOfType<AudioListener>() == null && Camera.main != null)
            Camera.main.gameObject.AddComponent<AudioListener>();

        musicSource = gameObject.AddComponent<AudioSource>();
        musicSource.playOnAwake = false;
        musicSource.loop = false;
        musicSource.volume = 0.42f;

        rollSource = gameObject.AddComponent<AudioSource>();
        rollSource.playOnAwake = false;
        rollSource.loop = true;
        rollSource.volume = 0f;

        sfxSource = gameObject.AddComponent<AudioSource>();
        sfxSource.playOnAwake = false;
        sfxSource.loop = false;
        sfxSource.volume = 0.65f;

        // Discover alpha_01..04.ogg in StreamingAssets/audio/music/ or StreamingAssets/audio/ (graceful zero-error fallback).
        availableTracks.Clear();
        availableTrackTitles.Clear();
        for (int i = 0; i < AlphaPlaylist.Length; i++)
        {
            string p1 = Path.Combine(Application.streamingAssetsPath, "audio", "music", AlphaPlaylist[i].file);
            string p2 = Path.Combine(Application.streamingAssetsPath, "audio", AlphaPlaylist[i].file);
            if (File.Exists(p1))
            {
                availableTracks.Add(p1);
                availableTrackTitles.Add(AlphaPlaylist[i].title);
            }
            else if (File.Exists(p2))
            {
                availableTracks.Add(p2);
                availableTrackTitles.Add(AlphaPlaylist[i].title);
            }
        }
        if (availableTracks.Count > 0)
            CycleRadioTrack(1);

        string rollPath = Path.Combine(Application.streamingAssetsPath, "audio", "roll.wav");
        if (File.Exists(rollPath)) StartCoroutine(LoadSfxClip(rollPath, AudioType.WAV, true));
        string landPath = Path.Combine(Application.streamingAssetsPath, "audio", "land.wav");
        if (File.Exists(landPath)) StartCoroutine(LoadSfxClip(landPath, AudioType.WAV, false));
    }

    void CycleRadioTrack(int step)
    {
        if (availableTracks.Count == 0 || musicSource == null) return;
        trackIndex = (trackIndex + step + availableTracks.Count) % availableTracks.Count;
        currentTrackTitle = availableTrackTitles[trackIndex];
        StartCoroutine(PlayTrackCoroutine(availableTracks[trackIndex]));
    }

    void ToggleRadioMute()
    {
        radioMuted = !radioMuted;
        if (musicSource != null)
            musicSource.mute = radioMuted;
    }

    IEnumerator PlayTrackCoroutine(string filePath)
    {
        using (var req = UnityWebRequestMultimedia.GetAudioClip(new Uri(filePath).AbsoluteUri, AudioType.OGGVORBIS))
        {
            yield return req.SendWebRequest();
            if (req.result == UnityWebRequest.Result.Success && musicSource != null)
            {
                var clip = DownloadHandlerAudioClip.GetContent(req);
                if (clip != null)
                {
                    musicSource.clip = clip;
                    musicSource.mute = radioMuted;
                    musicSource.Play();
                }
            }
        }
    }

    IEnumerator LoadSfxClip(string filePath, AudioType type, bool isRoll)
    {
        using (var req = UnityWebRequestMultimedia.GetAudioClip(new Uri(filePath).AbsoluteUri, type))
        {
            yield return req.SendWebRequest();
            if (req.result == UnityWebRequest.Result.Success)
            {
                var clip = DownloadHandlerAudioClip.GetContent(req);
                if (clip != null)
                {
                    if (isRoll && rollSource != null)
                    {
                        rollSource.clip = clip;
                        rollSource.Play();
                    }
                    else
                    {
                        landClip = clip;
                    }
                }
            }
        }
    }

    void UpdateAlphaAudio()
    {
        // Auto-advance playlist when track finishes.
        if (musicSource != null && availableTracks.Count > 0 && musicSource.clip != null && !musicSource.isPlaying && musicSource.time <= 0.01f)
            CycleRadioTrack(1);

        // Skate roll & grind loop pitch/volume parity with Godot skater_controller.gd.
        if (rollSource != null && rollSource.clip != null)
        {
            bool moving = (grounded || grinding || wallriding) && speed > 1.2f;
            if (moving)
            {
                float t = Mathf.Clamp01(speed / Boost);
                rollSource.volume = Mathf.Lerp(0.08f, 0.36f, t) * (grinding ? 1.35f : 1f);
                rollSource.pitch = Mathf.Clamp(0.8f + speed / 18f, 0.75f, 1.85f);
            }
            else
            {
                rollSource.volume = 0f;
            }
        }

        // Clean zero-bail landing thud parity.
        bool airborne = !grounded && !grinding && !wallriding && !poling && !inPipe;
        if (airborne)
        {
            wasAirborne = true;
        }
        else if (wasAirborne)
        {
            wasAirborne = false;
            if (sfxSource != null && landClip != null)
            {
                sfxSource.pitch = UnityEngine.Random.Range(0.92f, 1.08f);
                sfxSource.PlayOneShot(landClip, 0.7f);
            }
        }
    }
}
