using System;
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

    CharacterController body;
    Transform visual;
    SkatePose pose;
    GltfImport loaded;

    int rider;
    float yaw;
    float speed;
    float vy;
    float phase;
    float trickT;
    float landT;
    int trickIndex;
    string trickName = "";
    string status = "Loading rider…";
    bool grounded = true;

    const float Cruise = 12f;
    const float Boost = 18f;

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
        RenderSettings.fogDensity = 0.035f;
        Camera.main?.gameObject.SetActive(false);

        var camGo = new GameObject("FollowCamera");
        var cam = camGo.AddComponent<Camera>();
        cam.tag = "MainCamera";
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(0.05f, 0.03f, 0.1f);
        cam.fieldOfView = 62f;
        cam.nearClipPlane = 0.05f;
        cam.farClipPlane = 200f;

        body = gameObject.AddComponent<CharacterController>();
        body.height = 1.7f;
        body.radius = 0.32f;
        body.center = new Vector3(0f, 0.9f, 0f);
        body.slopeLimit = 50f;
        body.stepOffset = 0.3f;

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
        ground.transform.localScale = new Vector3(12f, 1f, 12f);
        Paint(ground, new Color(0.08f, 0.07f, 0.12f));
        for (int i = -4; i <= 4; i++)
        {
            var line = GameObject.CreatePrimitive(PrimitiveType.Cube);
            line.name = "Lane";
            line.transform.position = new Vector3(i * 8f, 0.02f, 0f);
            line.transform.localScale = new Vector3(0.15f, 0.04f, 80f);
            Paint(line, new Color(0.15f, 0.9f, 1f));
            Destroy(line.GetComponent<Collider>());
        }

        Ramp(new Vector3(0f, 0.4f, -18f), new Vector3(8f, 0.8f, 6f), -12f);
        Ramp(new Vector3(-16f, 0.7f, 6f), new Vector3(6f, 1.2f, 8f), 18f);
        Ramp(new Vector3(18f, 0.5f, 10f), new Vector3(7f, 1f, 5f), -8f);
        Rail(new Vector3(0f, 0.45f, 8f), 10f);
        Rail(new Vector3(-8f, 0.7f, -4f), 7f);
        Box(new Vector3(6f, 0.6f, 2f), new Vector3(2.2f, 1.2f, 2.2f), new Color(0.15f, 0.05f, 0.2f));
        Box(new Vector3(-5f, 0.45f, 12f), new Vector3(1.6f, 0.9f, 1.6f), new Color(0.05f, 0.12f, 0.18f));

        Light(new Vector3(0f, 8f, -6f), new Color(0.55f, 0.3f, 1f), 8f);
        Light(new Vector3(-10f, 5f, 8f), new Color(0f, 0.85f, 1f), 6f);
        Light(new Vector3(12f, 6f, 4f), new Color(1f, 0.2f, 0.55f), 5f);
        var sun = new GameObject("Sun").AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.intensity = 0.55f;
        sun.color = new Color(0.75f, 0.7f, 0.95f);
        sun.transform.rotation = Quaternion.Euler(50f, -30f, 0f);
    }

    static void Paint(GameObject go, Color color)
    {
        var r = go.GetComponent<Renderer>();
        if (r == null) return;
        var shader = Shader.Find("Standard");
        if (shader == null) shader = Shader.Find("Diffuse");
        r.material = new Material(shader);
        r.material.color = color;
        if (r.material.HasProperty("_EmissionColor"))
        {
            r.material.EnableKeyword("_EMISSION");
            r.material.SetColor("_EmissionColor", color * 0.35f);
        }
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

    static void Rail(Vector3 pos, float length)
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
        go.name = "Rail";
        go.transform.position = pos;
        go.transform.localScale = new Vector3(0.12f, length * 0.5f, 0.12f);
        go.transform.rotation = Quaternion.Euler(0f, 0f, 90f);
        Paint(go, new Color(0.6f, 0.85f, 1f));
    }

    static void Box(Vector3 pos, Vector3 scale, Color color)
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
        go.transform.position = pos;
        go.transform.localScale = scale;
        Paint(go, color);
    }

    static void Light(Vector3 pos, Color color, float range)
    {
        var l = new GameObject("Neon").AddComponent<Light>();
        l.type = LightType.Point;
        l.color = color;
        l.range = range;
        l.intensity = 3.5f;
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
        pose.Bind(holder.transform, RiderColor(index));
        status = pose.ready
            ? Riders[index].ToUpper() + "  ·  WASD  space  F  shift  1-4"
            : Riders[index] + " loaded, but the skeleton was not found";
    }

    void Update()
    {
        for (int i = 0; i < Riders.Length; i++)
        {
            if (Input.GetKeyDown(KeyCode.Alpha1 + i))
                _ = LoadRider(i);
        }

        float dt = Time.deltaTime;
        float x = (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow) ? -1f : 0f)
            + (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow) ? 1f : 0f);
        float y = (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow) ? 1f : 0f)
            + (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow) ? -1f : 0f);
        bool boosting = Input.GetKey(KeyCode.LeftShift) && y > 0.1f;

        if (Mathf.Abs(x) > 0.1f)
            yaw += x * (speed > 3f ? 130f : 200f) * dt;

        float target = 0f;
        if (y > 0.1f) target = boosting ? Boost : Cruise;
        else if (y < -0.1f) target = speed > 2f ? 0f : -6f;
        speed = Mathf.MoveTowards(speed, target, (y > 0.1f ? 16f : 22f) * dt);

        grounded = body.isGrounded;
        if (grounded && vy < 0f) vy = -2f;
        if (grounded && Input.GetKeyDown(KeyCode.Space))
        {
            vy = 7.2f;
            grounded = false;
        }
        vy -= 18f * dt;

        if (Input.GetKeyDown(KeyCode.F) && trickT <= 0f)
        {
            trickName = Tricks[trickIndex % Tricks.Length];
            trickIndex++;
            trickT = trickName.Contains("1080") || trickName.Contains("1260") ? 1.15f : 0.85f;
        }
        if (trickT > 0f) trickT -= dt;
        if (!grounded) landT = 0.22f;
        else if (landT > 0f) landT -= dt;

        var forward = Quaternion.Euler(0f, yaw, 0f) * Vector3.forward;
        if (speed < 0f) forward = -forward;
        var move = forward * Mathf.Abs(speed) + Vector3.up * vy;
        body.Move(move * dt);

        float spin = 0f;
        float pitch = 0f;
        if (trickT > 0.12f && !grounded)
        {
            float u = Mathf.Clamp01(1f - trickT / 0.85f);
            if (trickName.Contains("BACK") || trickName == "BIO") pitch = -360f * u;
            else if (trickName == "FRONTFLIP") pitch = 360f * u;
            else
                spin = u * (trickName.Contains("540") ? 540f : trickName.Contains("720") ? 720f : trickName.Contains("900") ? 900f : trickName.Contains("1080") ? 1080f : trickName.Contains("1260") ? 1260f : 360f);
        }
        // glTF faces the opposite way from Unity forward.
        float face = speed < 0f ? 0f : 180f;
        visual.localRotation = Quaternion.Euler(pitch, yaw + face + spin, 0f);

        if (speed > 1.2f && grounded && trickT <= 0f && !boosting)
            phase += dt * Mathf.Lerp(5.5f, 8f, speed / Cruise);

        if (pose.ready)
        {
            bool braking = (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow)) && speed > 2f && grounded;
            if (trickT > 0f) pose.Play(SkatePose.TrickClip(trickName));
            else if (landT > 0.02f) pose.Play("Land");
            else if (!grounded) pose.Play("Air");
            else if (braking) pose.Play("Brake");
            else if (boosting || speed > Cruise * 0.92f)
            {
                pose.Play("Boost");
                pose.Advance(dt, speed, true);
            }
            else if (speed > 0.8f)
            {
                pose.Play("Stride");
                pose.Advance(dt, speed, false);
            }
            else pose.Play("Idle");
            if (grounded) pose.SpinWheels(Mathf.Abs(speed), dt);
        }
        FollowCamera();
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
        var want = transform.position + Vector3.up * 1.35f + back * 3.4f;
        cam.transform.position = Vector3.Lerp(cam.transform.position, want, 1f - Mathf.Exp(-8f * Time.deltaTime));
        cam.transform.LookAt(transform.position + Vector3.up * 1.15f);
    }

    void OnGUI()
    {
        var style = new GUIStyle(GUI.skin.label) { fontSize = 18, richText = true };
        style.normal.textColor = Color.white;
        string clip = pose.ready ? pose.Playing : "no clip";
        string trick = trickT > 0f ? "\n<b>" + trickName + "</b>" : "";
        GUI.Label(new Rect(24, 18, 900, 140), status + "\n" + clip + trick + "\n" + Mathf.RoundToInt(speed * 10f) / 10f + " m/s", style);
    }
}
