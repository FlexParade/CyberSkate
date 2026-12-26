using System;
using System.Collections;
using System.Collections.Generic;
using System.Reflection;
using UnityEngine;
using UnityEngine.Networking;

// Standalone Unity audio for CyberSkate. Hook: SkateAudio.EnsureInstance();
// Zero bails: there is no bail audio, method, or gameplay hook in this component.
// SkateGame retains ownership of its existing landing and rolling sounds.
[DefaultExecutionOrder(100)]
public sealed class SkateAudio : MonoBehaviour
{
    public static SkateAudio Instance { get; private set; }

    // (title, zero-based index, total tracks)
    public event Action<string, int, int> OnTrackChanged;
    public event Action<string> OnAtmosphereChanged;
    public event Action<string> OnStageChanged;

    public bool automaticGameplayAudio = true;

    static readonly string[] TrackTitles =
    {
        "All I Need Is One Night", "Untitled Track", "Iceman", "Spankin"
    };
    static readonly string[] TrackPaths =
    {
        "music/alpha_01_all_i_need_is_one_night.ogg",
        "music/alpha_02_untitled.ogg",
        "music/alpha_03_iceman.ogg",
        "music/alpha_04_spankin.ogg"
    };
    static readonly string[] SfxIds =
    {
        "jump", "trick_pop", "trick_complete", "boost", "graffiti_spray",
        "combo_up", "police_alert", "grind_metal_loop", "grind_concrete_loop",
        "wallride_loop", "pole_spiral_loop", "spray_can_rattle",
        "trick_combo_hit_1", "trick_combo_hit_2", "trick_combo_hit_3",
        "grind_boost_burst", "challenge_sting",
        "ui_equip", "ui_swatch", "ui_dialogue_blip", "crew_recruit_fanfare",
        "graffiti_stamp", "stage_snap", "stage_delete"
    };
    static readonly Dictionary<string, float> Cooldowns = new Dictionary<string, float>
    {
        { "jump", 0.12f }, { "boost", 0.25f }, { "trick_pop", 0.07f },
        { "trick_complete", 0.12f }, { "graffiti_spray", 0.30f },
        { "combo_up", 0.07f }, { "police_alert", 1.0f },
        { "spray_can_rattle", 0.50f }, { "trick_combo_hit_1", 0.07f },
        { "trick_combo_hit_2", 0.07f }, { "trick_combo_hit_3", 0.07f },
        { "grind_boost_burst", 0.15f }, { "challenge_sting", 0.20f },
        { "ui_equip", 0.100f }, { "ui_swatch", 0.040f }, { "ui_dialogue_blip", 0.040f }, { "crew_recruit_fanfare", 1.200f }, { "graffiti_stamp", 0.150f }, { "stage_snap", 0.080f }, { "stage_delete", 0.100f }
    };
    static readonly Dictionary<string, float> UiCreatorPitchVariance = new Dictionary<string, float>
    {
        { "ui_equip", 0.020f }, { "ui_swatch", 0.030f }, { "ui_dialogue_blip", 0.060f }, { "crew_recruit_fanfare", 0.005f }, { "graffiti_stamp", 0.025f }, { "stage_snap", 0.030f }, { "stage_delete", 0.030f }
    };
    static readonly Dictionary<string, string> StageAtmospheres = new Dictionary<string, string>
    {
        { "night_market_lot", "night_time" },
        { "neon_downtown_core", "night_time" },
        { "sunburst_boulevard", "broad_daylight" },
        { "neo_market_arcade_strip", "sunset" },
        { "harbor_container_docks", "broad_daylight" },
        { "pier_07_sunset_boardwalk", "sunset" },
        { "harbor_line_subway_maglev", "night_time" },
        { "club_pulse_underground", "nightclub" },
        { "industrial_power_grid", "sunset" },
        { "chrome_highway_overpass", "night_time" },
        { "residential_back_alleys", "broad_daylight" },
        { "temple_rooftops", "sunset" },
        { "skyline_spire_district", "night_time" },
        { "all_city_stadium_arena", "nightclub" }
    };

    const int PoolSize = 10;
    const float MaxSpeed = 23f;
    const float CrossfadeSeconds = 1.5f;

    sealed class LoopVoice
    {
        public string id;
        public AudioSource source;
        public bool active;
        public float envelope;
        public float level;
        public float target;
    }

    sealed class PendingCue
    {
        public string id;
        public float volume;
        public float pitch;
        public float expires;
    }

    readonly Dictionary<string, AudioClip> clips = new Dictionary<string, AudioClip>();
    readonly Dictionary<string, float> lastPlayed = new Dictionary<string, float>();
    readonly Dictionary<string, LoopVoice> loops = new Dictionary<string, LoopVoice>();
    readonly List<PendingCue> pending = new List<PendingCue>();
    readonly HashSet<UnityWebRequest> requests = new HashSet<UnityWebRequest>();
    readonly AudioSource[] pool = new AudioSource[PoolSize];
    readonly float[] poolStarted = new float[PoolSize];
    readonly float[] poolVolumes = new float[PoolSize];
    readonly AudioSource[] ambient = new AudioSource[2];
    readonly string[] ambientIds = new string[2];
    readonly float[] ambientGains = new float[2];
    readonly float[] ambientFrom = new float[2];

    AudioSource music;
    int poolCursor;
    int trackIndex;
    int musicRequest;
    int ambientRequest;
    int ambientIndex;
    bool initialized;
    bool duplicate;
    bool musicLoading;
    bool musicActive;
    bool muted;
    bool manualPaused;
    bool pauseActive;
    bool environmentActive;
    float musicVolume = Db(-8.5f);
    float sfxVolume = Db(-1.5f);
    float musicStartedAt;
    float lastMusicTime;
    float duckGain = 1f;
    float duckTarget = 1f;
    float pauseGain = 1f;
    float ambientFade = 1f;
    float nextGameSearch;
    string currentStage = "night_market_lot";
    string currentAtmosphere = "night_time";
    Coroutine duckRoutine;
    Coroutine pauseRoutine;

    public string CurrentTrackTitle { get { return TrackTitles[trackIndex]; } }
    public int CurrentTrackIndex { get { return trackIndex; } }
    public int TrackCount { get { return TrackPaths.Length; } }
    public string CurrentStage { get { return currentStage; } }
    public string CurrentAtmosphere { get { return currentAtmosphere; } }
    public bool IsMuted { get { return muted; } }

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
    static void ResetSingleton()
    {
        Instance = null;
    }

    public static SkateAudio EnsureInstance()
    {
        if (Instance != null) return Instance;
        SkateAudio existing = FindObjectOfType<SkateAudio>();
        if (existing != null)
        {
            if (!existing.gameObject.activeSelf) existing.gameObject.SetActive(true);
            if (!existing.enabled) existing.enabled = true;
            existing.Initialize();
            return Instance != null ? Instance : existing;
        }
        var go = new GameObject("SkateAudio");
        return go.AddComponent<SkateAudio>();
    }

    void Awake()
    {
        Initialize();
    }

    void Initialize()
    {
        if (initialized || duplicate) return;
        if (Instance != null && Instance != this)
        {
            duplicate = true;
            Destroy(this);
            return;
        }
        Instance = this;
        initialized = true;
        if (transform.parent == null) DontDestroyOnLoad(gameObject);

        music = CreateSource("Music", false);
        music.priority = 0;
        for (int i = 0; i < PoolSize; i++)
            pool[i] = CreateSource("SFX_" + i.ToString("00"), false);
        foreach (string id in new[] { "grind_metal_loop", "grind_concrete_loop", "wallride_loop", "pole_spiral_loop" })
            loops[id] = new LoopVoice { id = id, source = CreateSource("Loop_" + id, true) };
        for (int i = 0; i < 2; i++)
        {
            ambient[i] = CreateSource("Ambience_" + i, true);
            ambient[i].priority = 200;
        }
        BindGame();
        EnsureListener();
        PlayTrack(0);
        StartCoroutine(LoadAllSfx());
    }

    AudioSource CreateSource(string sourceName, bool loop)
    {
        var child = new GameObject(sourceName);
        child.transform.SetParent(transform, false);
        AudioSource source = child.AddComponent<AudioSource>();
        source.playOnAwake = false;
        source.loop = loop;
        source.spatialBlend = 0f;
        source.dopplerLevel = 0f;
        source.volume = 0f;
        return source;
    }

    void EnsureListener()
    {
        if (FindObjectOfType<AudioListener>() != null) return;
        if (Camera.main != null) Camera.main.gameObject.AddComponent<AudioListener>();
        else gameObject.AddComponent<AudioListener>();
    }

    static string AudioUrl(string relative)
    {
        string full = Application.streamingAssetsPath.TrimEnd('/') + "/audio/" + relative;
        if (full.Contains("://")) return full; // WebGL and Android URLs.
        return new Uri(full).AbsoluteUri;      // Desktop file paths, including spaces.
    }

    IEnumerator LoadClip(string relative, Action<AudioClip> completed)
    {
        AudioType type = relative.EndsWith(".wav", StringComparison.OrdinalIgnoreCase)
            ? AudioType.WAV : AudioType.OGGVORBIS;
        UnityWebRequest request = UnityWebRequestMultimedia.GetAudioClip(AudioUrl(relative), type);
        requests.Add(request);
        AudioClip clip = null;
        try
        {
            yield return request.SendWebRequest();
            if (request.result == UnityWebRequest.Result.Success)
            {
                clip = DownloadHandlerAudioClip.GetContent(request);
                if (clip != null) clip.name = relative;
            }
            if (clip == null)
                Debug.LogWarning("SkateAudio: could not load " + relative + ": " + request.error);
        }
        finally
        {
            requests.Remove(request);
            request.Dispose();
        }
        completed(clip);
    }

    IEnumerator LoadAllSfx()
    {
        foreach (string id in SfxIds)
        {
            string cue = id;
            yield return LoadClip("sfx/" + cue + ".wav", clip =>
            {
                if (clip != null) clips[cue] = clip;
            });
        }
    }

    // --- Music ---------------------------------------------------------------

    public void NextTrack() { RequestTrack(trackIndex + 1, 1); }
    public void PrevTrack() { RequestTrack(trackIndex - 1, -1); }
    public void PlayTrack(int index) { RequestTrack(index, 1); }

    public void StopMusic()
    {
        if (!initialized) return;
        musicRequest++;
        musicLoading = false;
        musicActive = false;
        ReleaseMusic();
    }

    static int Wrap(int index, int count)
    {
        return (index % count + count) % count;
    }

    void RequestTrack(int index, int direction)
    {
        if (!initialized || duplicate || !isActiveAndEnabled) return;
        trackIndex = Wrap(index, TrackPaths.Length);
        musicRequest++;
        musicActive = true;
        musicLoading = true;
        ReleaseMusic();
        StartCoroutine(LoadMusic(musicRequest, trackIndex, direction));
    }

    IEnumerator LoadMusic(int token, int index, int direction)
    {
        for (int attempt = 0; attempt < TrackPaths.Length; attempt++)
        {
            int candidate = Wrap(index + attempt * direction, TrackPaths.Length);
            AudioClip loaded = null;
            yield return LoadClip(TrackPaths[candidate], clip => loaded = clip);
            if (token != musicRequest || !musicActive)
            {
                if (loaded != null) Destroy(loaded);
                yield break;
            }
            if (loaded == null) continue;

            trackIndex = candidate;
            music.clip = loaded;
            music.loop = false;
            music.mute = muted;
            musicLoading = false;
            lastMusicTime = 0f;
            musicStartedAt = Time.unscaledTime;
            ApplyMusicVolume();
            music.Play();
            SyncLegacyHud();
            if (OnTrackChanged != null) OnTrackChanged(CurrentTrackTitle, trackIndex, TrackPaths.Length);
            yield break;
        }
        musicLoading = false;
        musicActive = false;
    }

    void ReleaseMusic()
    {
        if (music == null) return;
        music.Stop();
        AudioClip old = music.clip;
        music.clip = null;
        if (old != null) Destroy(old);
    }

    /// <summary>Mutes or unmutes the soundtrack, matching the existing radio mute.</summary>
    public void ToggleMute() { SetMuted(!muted); }

    public void SetMuted(bool value)
    {
        muted = value;
        if (music != null) music.mute = muted;
        SyncLegacyHud();
    }

    /// <summary>Linear soundtrack volume, 0 to 1, before ducking.</summary>
    public void SetMusicVolume(float volume)
    {
        if (float.IsNaN(volume)) return;
        musicVolume = Mathf.Clamp01(volume);
        ApplyMusicVolume();
    }

    /// <summary>Linear effects and ambience volume, 0 to 1.</summary>
    public void SetSfxVolume(float volume)
    {
        if (float.IsNaN(volume)) return;
        sfxVolume = Mathf.Clamp01(volume);
        if (!initialized) return;
        for (int i = 0; i < PoolSize; i++)
            pool[i].volume = Mathf.Clamp01(poolVolumes[i] * sfxVolume);
        UpdateLoops(0f);
        ApplyAmbientVolumes();
    }

    void ApplyMusicVolume()
    {
        if (music == null) return;
        music.volume = Mathf.Clamp01(musicVolume * Mathf.Min(duckGain, pauseGain));
        music.mute = muted;
    }

    // --- One-shot effects ----------------------------------------------------

    public void PlayJump() { PlaySfx("jump", 1f, 1f); }
    public void PlayTrickPop() { PlaySfx("trick_pop", 1f, 1f); }

    public void PlayTrickComboHit(int step)
    {
        int hit = (Mathf.Max(step, 1) - 1) % 3 + 1;
        float volume = hit == 1 ? Db(-2.5f) : hit == 2 ? Db(-1.2f) : 1f;
        if (PlaySfx("trick_combo_hit_" + hit, volume, 1f) && hit == 3)
            DuckMusic(-3f, 0.25f, 0.35f);
    }

    public void PlayTrickComplete() { PlaySfx("trick_complete", Db(-1f), 1f); }
    public void PlayBoost() { PlaySfx("boost", Db(-1f), 1f); }
    public void PlayGrindBoost() { PlaySfx("grind_boost_burst", Db(-1.5f), 1f); }
    public void PlaySprayRattle() { PlaySfx("spray_can_rattle", Db(-3f), 1f); }

    public void PlayGraffitiSpray()
    {
        if (PlaySfx("graffiti_spray", Db(-1f), 1f))
            DuckMusic(-5f, 1.5f, 0.5f);
    }

    public void PlayComboUp(int combo)
    {
        float lift = Mathf.Clamp(combo - 1, 0, 8) * 0.006f;
        PlaySfx("combo_up", Db(-3f), 1f + lift);
    }

    public void PlayChallengeSting()
    {
        if (PlaySfx("challenge_sting", Db(-1f), 1f))
            DuckMusic(-3f, 0.5f, 0.4f);
    }

    public void PlayPoliceAlert()
    {
        if (PlaySfx("police_alert", Db(-1f), 1f))
            DuckMusic(-8f, 1.4f, 0.7f);
    }

    // --- UI, wardrobe, and creator helpers (§7C–§7E) -------------------------

    public void PlayUiEquip() { PlaySfx("ui_equip", Db(-5.0f), 1f); }

    public void PlayUiSwatch() { PlaySfx("ui_swatch", Db(-8.0f), 1f); }

    public void PlayUiDialogueBlip() { PlaySfx("ui_dialogue_blip", Db(-10.0f), 1f); }

    public void PlayCrewRecruitFanfare()
    {
        if (PlaySfx("crew_recruit_fanfare", Db(-1.5f), 1f))
            DuckMusic(-5.0f, 1.15f, 0.50f);
    }

    public void PlayGraffitiStamp()
    {
        if (PlaySfx("graffiti_stamp", Db(-2.0f), 1f))
            DuckMusic(-2.5f, 0.20f, 0.30f);
    }

    public void PlayStageSnap() { PlaySfx("stage_snap", Db(-5.0f), 1f); }

    public void PlayStageDelete() { PlaySfx("stage_delete", Db(-5.0f), 1f); }

    bool PlaySfx(string id, float volume, float pitch)
    {
        if (!initialized || duplicate || !isActiveAndEnabled) return false;
        float now = Time.unscaledTime;
        float last;
        float cooldown;
        if (!Cooldowns.TryGetValue(id, out cooldown)) cooldown = 0.06f;
        if (lastPlayed.TryGetValue(id, out last) && now - last < cooldown) return false;

        AudioClip clip;
        if (!clips.TryGetValue(id, out clip) || clip == null)
        {
            if (Array.IndexOf(SfxIds, id) < 0 || id.EndsWith("_loop", StringComparison.Ordinal)) return false;
            if (pending.Count < PoolSize)
                pending.Add(new PendingCue { id = id, volume = volume, pitch = pitch, expires = now + 0.35f });
            lastPlayed[id] = now;
            return true;
        }
        StartOneShot(id, clip, volume, pitch);
        lastPlayed[id] = now;
        return true;
    }

    void StartOneShot(string id, AudioClip clip, float volume, float pitch)
    {
        int chosen = -1;
        for (int n = 0; n < PoolSize; n++)
        {
            int i = (poolCursor + n) % PoolSize;
            if (!pool[i].isPlaying)
            {
                chosen = i;
                break;
            }
        }
        if (chosen < 0)
        {
            chosen = 0;
            for (int i = 1; i < PoolSize; i++)
                if (poolStarted[i] < poolStarted[chosen]) chosen = i;
            pool[chosen].Stop();
        }
        bool tonal = id.StartsWith("trick_combo_hit_", StringComparison.Ordinal)
            || id == "challenge_sting" || id == "combo_up" || id == "trick_complete";
        float variance = tonal ? UnityEngine.Random.Range(0.995f, 1.005f)
                               : UnityEngine.Random.Range(0.96f, 1.05f);
        float uiVariance;
        if (UiCreatorPitchVariance.TryGetValue(id, out uiVariance))
            variance = UnityEngine.Random.Range(1f - uiVariance, 1f + uiVariance);
        AudioSource source = pool[chosen];
        source.clip = clip;
        source.pitch = Mathf.Clamp(pitch * variance, 0.25f, 3f);
        poolVolumes[chosen] = volume;
        source.volume = Mathf.Clamp01(volume * sfxVolume);
        poolStarted[chosen] = Time.unscaledTime;
        poolCursor = (chosen + 1) % PoolSize;
        source.Play();
    }

    void UpdatePending()
    {
        for (int i = pending.Count - 1; i >= 0; i--)
        {
            PendingCue cue = pending[i];
            AudioClip clip;
            if (Time.unscaledTime > cue.expires)
                pending.RemoveAt(i);
            else if (clips.TryGetValue(cue.id, out clip) && clip != null)
            {
                pending.RemoveAt(i);
                StartOneShot(cue.id, clip, cue.volume, cue.pitch);
            }
        }
    }

    // --- Movement loops ------------------------------------------------------

    public void UpdateGrind(bool active, float speed, string surface = "metal")
    {
        if (!initialized || duplicate) return;
        string kind = (surface ?? "metal").ToLowerInvariant();
        bool concrete = kind == "concrete" || kind == "ledge" || kind == "curb"
            || kind == "asphalt" || kind == "stone";
        SetLoop("grind_metal_loop", active && !concrete, speed);
        SetLoop("grind_concrete_loop", active && concrete, speed);
    }

    public void UpdateWallride(bool active, float speed)
    {
        if (initialized && !duplicate) SetLoop("wallride_loop", active, speed);
    }

    public void UpdatePoleSpiral(bool active, float speed)
    {
        if (initialized && !duplicate) SetLoop("pole_spiral_loop", active, speed);
    }

    public void StopLoops()
    {
        UpdateGrind(false, 0f);
        UpdateWallride(false, 0f);
        UpdatePoleSpiral(false, 0f);
    }

    void SetLoop(string id, bool active, float speed)
    {
        LoopVoice loop = loops[id];
        loop.active = active;
        if (active)
            loop.target = float.IsNaN(speed) ? 0f : Mathf.Clamp01(Mathf.Abs(speed) / MaxSpeed);
    }

    void UpdateLoops(float dt)
    {
        foreach (LoopVoice loop in loops.Values)
        {
            AudioSource source = loop.source;
            if (loop.active && !source.isPlaying && !pauseActive)
            {
                AudioClip clip;
                if (clips.TryGetValue(loop.id, out clip) && clip != null)
                {
                    source.clip = clip;
                    loop.envelope = 0f;
                    loop.level = loop.target;
                    source.volume = 0f;
                    source.Play();
                }
            }
            loop.envelope = Mathf.MoveTowards(loop.envelope, loop.active ? 1f : 0f,
                dt / (loop.active ? 0.10f : 0.16f));
            loop.level = Mathf.Lerp(loop.level, loop.target, 1f - Mathf.Exp(-12f * dt));
            if (!loop.active && loop.envelope <= 0f)
            {
                if (source.isPlaying || source.clip != null)
                {
                    source.Stop();
                    source.clip = null;
                }
                source.volume = 0f;
                continue;
            }
            float relative = sfxVolume / Db(-1.5f);
            source.volume = Mathf.Clamp01(Db(Mathf.Lerp(-6f, -4f, loop.level)) * relative * loop.envelope);
            source.pitch = Mathf.Lerp(0.88f, 1.12f, loop.level);
        }
    }

    // --- Stages and atmospheres ----------------------------------------------

    public void SetStage(string stageId)
    {
        string atmosphere;
        if (stageId == null || !StageAtmospheres.TryGetValue(stageId, out atmosphere))
        {
            Debug.LogWarning("SkateAudio: unknown stage: " + stageId);
            return;
        }
        bool changed = currentStage != stageId;
        currentStage = stageId;
        ApplyAtmosphere(atmosphere);
        if (changed && OnStageChanged != null) OnStageChanged(currentStage);
    }

    public void SetAtmosphere(string atmosphere)
    {
        if (atmosphere != "broad_daylight" && atmosphere != "sunset"
            && atmosphere != "night_time" && atmosphere != "nightclub")
        {
            Debug.LogWarning("SkateAudio: unknown atmosphere: " + atmosphere);
            return;
        }
        ApplyAtmosphere(atmosphere);
    }

    void ApplyAtmosphere(string atmosphere)
    {
        if (!initialized || duplicate || !isActiveAndEnabled) return;
        if (environmentActive && currentAtmosphere == atmosphere) return;
        bool changed = currentAtmosphere != atmosphere;
        currentAtmosphere = atmosphere;
        environmentActive = true;
        ambientRequest++;
        StartCoroutine(LoadAtmosphere(ambientRequest, atmosphere));
        // Stage and atmosphere changes deliberately leave the four-track playlist running.
        if (changed && OnAtmosphereChanged != null) OnAtmosphereChanged(atmosphere);
    }

    IEnumerator LoadAtmosphere(int token, string atmosphere)
    {
        AudioClip loaded = null;
        yield return LoadClip("ambient/amb_" + atmosphere + ".ogg", clip => loaded = clip);
        if (token != ambientRequest)
        {
            if (loaded != null) Destroy(loaded);
            yield break;
        }
        if (loaded == null)
        {
            environmentActive = false;
            yield break;
        }

        int next = 1 - ambientIndex;
        ReleaseAmbient(next);
        ambientIndex = next;
        ambientIds[next] = atmosphere;
        ambient[next].clip = loaded;
        ambient[next].loop = true;
        ambient[next].volume = 0f;
        ambientGains[next] = 0f;
        ambient[next].Play();
        if (pauseActive) ambient[next].Pause();
        for (int i = 0; i < 2; i++) ambientFrom[i] = ambientGains[i];
        ambientFade = 0f;
    }

    void UpdateAmbience(float dt)
    {
        if (ambientFade >= 1f) return;
        ambientFade = Mathf.Min(1f, ambientFade + dt / CrossfadeSeconds);
        float angle = ambientFade * Mathf.PI * 0.5f;
        float c = Mathf.Cos(angle);
        float s = Mathf.Sin(angle);
        for (int i = 0; i < 2; i++)
        {
            if (i == ambientIndex)
                ambientGains[i] = Mathf.Sqrt(ambientFrom[i] * ambientFrom[i] * c * c + s * s);
            else
                ambientGains[i] = ambientFrom[i] * c;
            if (ambientFade >= 1f && i != ambientIndex)
                ReleaseAmbient(i);
        }
        ApplyAmbientVolumes();
    }

    void ApplyAmbientVolumes()
    {
        if (!initialized) return;
        float relative = sfxVolume / Db(-1.5f);
        for (int i = 0; i < 2; i++)
        {
            if (ambient[i] == null) continue;
            float level = ambientIds[i] == "nightclub" ? -22f : -20f;
            ambient[i].volume = Mathf.Clamp01(Db(level) * relative * ambientGains[i]);
        }
    }

    void ReleaseAmbient(int i)
    {
        AudioSource source = ambient[i];
        if (source == null) return;
        source.Stop();
        AudioClip old = source.clip;
        source.clip = null;
        if (old != null) Destroy(old);
        ambientGains[i] = 0f;
        ambientIds[i] = null;
    }

    // --- Ducking -------------------------------------------------------------

    public void DuckMusic(float targetDb = -6f, float holdSeconds = 0.6f, float releaseSeconds = 0.5f)
    {
        if (!initialized || duplicate || !isActiveAndEnabled) return;
        float target = Db(Mathf.Clamp(targetDb, -40f, 0f));
        if (duckRoutine != null)
        {
            target = Mathf.Min(target, Mathf.Min(duckGain, duckTarget));
            StopCoroutine(duckRoutine);
        }
        duckTarget = target;
        duckRoutine = StartCoroutine(DuckRoutine(target, holdSeconds, releaseSeconds));
    }

    IEnumerator DuckRoutine(float target, float holdSeconds, float releaseSeconds)
    {
        float from = duckGain;
        float elapsed = 0f;
        while (elapsed < 0.08f)
        {
            elapsed += Time.unscaledDeltaTime;
            duckGain = Mathf.Lerp(from, target, Mathf.Clamp01(elapsed / 0.08f));
            ApplyMusicVolume();
            yield return null;
        }
        duckGain = target;
        ApplyMusicVolume();
        elapsed = 0f;
        while (elapsed < holdSeconds)
        {
            elapsed += Time.unscaledDeltaTime;
            yield return null;
        }
        duckTarget = 1f;
        elapsed = 0f;
        float release = Mathf.Max(releaseSeconds, 0.01f);
        while (elapsed < release)
        {
            elapsed += Time.unscaledDeltaTime;
            float t = Mathf.Clamp01(elapsed / release);
            duckGain = Mathf.Lerp(target, 1f, t * t * (3f - 2f * t));
            ApplyMusicVolume();
            yield return null;
        }
        duckGain = 1f;
        duckRoutine = null;
        ApplyMusicVolume();
    }

    public void SetPaused(bool paused)
    {
        manualPaused = paused;
        RefreshPause();
    }

    void RefreshPause()
    {
        if (!initialized || duplicate) return;
        bool paused = manualPaused || Time.timeScale <= 0f;
        if (paused == pauseActive) return;
        pauseActive = paused;
        foreach (LoopVoice loop in loops.Values)
        {
            if (paused) loop.source.Pause();
            else loop.source.UnPause();
        }
        foreach (AudioSource source in pool)
        {
            if (paused) source.Pause();
            else source.UnPause();
        }
        foreach (AudioSource source in ambient)
        {
            if (paused) source.Pause();
            else source.UnPause();
        }
        if (pauseRoutine != null) StopCoroutine(pauseRoutine);
        if (isActiveAndEnabled)
            pauseRoutine = StartCoroutine(PauseDuckRoutine(paused ? Db(-10f) : 1f, paused ? 0.18f : 0.4f));
    }

    IEnumerator PauseDuckRoutine(float target, float duration)
    {
        float from = pauseGain;
        float elapsed = 0f;
        while (elapsed < duration)
        {
            elapsed += Time.unscaledDeltaTime;
            pauseGain = Mathf.Lerp(from, target, Mathf.Clamp01(elapsed / duration));
            ApplyMusicVolume();
            yield return null;
        }
        pauseGain = target;
        pauseRoutine = null;
        ApplyMusicVolume();
    }

    // --- Frame updates -------------------------------------------------------

    void Update()
    {
        if (!initialized || duplicate) return;
        if (game == null && Time.unscaledTime >= nextGameSearch)
        {
            nextGameSearch = Time.unscaledTime + 1f;
            BindGame();
        }
        SuppressLegacyMusic();
        RefreshPause();
        UpdatePending();

        if (musicActive && !musicLoading && music.clip != null)
        {
            if (music.isPlaying)
            {
                lastMusicTime = music.time;
            }
            else if (Time.unscaledTime - musicStartedAt > 0.2f)
            {
                if (lastMusicTime > 0f && lastMusicTime + Time.unscaledDeltaTime >= music.clip.length - 1.0f)
                {
                    NextTrack();
                }
                else if (HasUserActivation())
                {
                    // Browsers may block autoplay until the first user gesture.
                    music.Play();
                    musicStartedAt = Time.unscaledTime;
                }
            }
        }

        if (game == null || !LegacyHasRadio())
            ReadStandaloneRadioInput();

        if (!pauseActive)
        {
            UpdateLoops(Time.deltaTime);
            UpdateAmbience(Time.deltaTime);
        }
    }

    void LateUpdate()
    {
        if (!initialized || duplicate) return;
        if (game != null)
        {
            ForwardLegacyRadio();
            SuppressLegacyMusic();
            if (automaticGameplayAudio) ObserveGame();
        }
    }

    static bool HasUserActivation()
    {
        return Input.anyKeyDown || Input.GetMouseButtonDown(0) || Input.touchCount > 0;
    }

    void ReadStandaloneRadioInput()
    {
        if (Input.GetKeyDown(KeyCode.RightBracket) || Input.GetKeyDown(KeyCode.N))
            NextTrack();
        else if (Input.GetKeyDown(KeyCode.LeftBracket))
            PrevTrack();
        else if (Input.GetKeyDown(KeyCode.M))
            ToggleMute();
    }

    // --- Optional adapter for the existing SkateGame --------------------------
    // Reads the existing private state so Technical Director needs only one hook.
    // Set automaticGameplayAudio = false when calling the public SFX API directly.

    SkateGame game;
    readonly Dictionary<string, FieldInfo> gameFields = new Dictionary<string, FieldInfo>();
    FieldInfo grindLabelField;
    bool observed;
    int legacyTrackIndex;
    bool legacyMuted;
    float previousVy, previousBoost, previousTrickTime;
    int previousCombo, previousTotal, previousCans, previousGrindStep;
    string previousDiag = "";
    bool previousGrinding, previousWallriding;

    static FieldInfo FindField(Type type, string name)
    {
        return type.GetField(name, BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic);
    }

    public void BindGame(SkateGame target)
    {
        RestoreLegacyMusic();
        game = target;
        observed = false;
        gameFields.Clear();
        if (game == null) return;
        foreach (string name in new[]
        {
            "musicSource", "availableTracks", "trackIndex", "radioMuted", "currentTrackTitle",
            "speed", "vy", "grinding", "wallriding", "poling", "boostLeft", "trickT",
            "comboCount", "totalScore", "cans", "diag", "grindIndex", "grinds", "grindStep"
        })
        {
            FieldInfo field = FindField(typeof(SkateGame), name);
            if (field != null) gameFields[name] = field;
        }
        legacyTrackIndex = Read("trackIndex", -1);
        legacyMuted = Read("radioMuted", false);
        if (legacyMuted) muted = true;
        SuppressLegacyMusic();
        ApplyMusicVolume();
    }

    void BindGame()
    {
        SkateGame found = FindObjectOfType<SkateGame>();
        if (found != null) BindGame(found);
    }

    T Read<T>(string name, T fallback)
    {
        FieldInfo field;
        if (game == null || !gameFields.TryGetValue(name, out field)) return fallback;
        object value = field.GetValue(game);
        return value is T ? (T)value : fallback;
    }

    void Write(string name, object value)
    {
        FieldInfo field;
        if (game != null && gameFields.TryGetValue(name, out field) && field.FieldType == value.GetType())
            field.SetValue(game, value);
    }

    bool LegacyHasRadio()
    {
        FieldInfo field;
        if (game == null || !gameFields.TryGetValue("availableTracks", out field)) return false;
        ICollection tracks = field.GetValue(game) as ICollection;
        return tracks != null && tracks.Count > 0;
    }

    void SuppressLegacyMusic()
    {
        if (game == null) return;
        AudioSource legacy = Read<AudioSource>("musicSource", null);
        if (legacy == null) return;
        legacy.volume = 0f;
        legacy.mute = true;
        if (legacy.isPlaying) legacy.Stop();
        // Clearing the clip prevents SkateGame's legacy auto-advance.
        if (legacy.clip != null)
        {
            AudioClip unused = legacy.clip;
            legacy.clip = null;
            Destroy(unused);
        }
    }

    void RestoreLegacyMusic()
    {
        if (game == null) return;
        AudioSource legacy = Read<AudioSource>("musicSource", null);
        if (legacy != null)
        {
            legacy.volume = 0.42f;
            legacy.mute = Read("radioMuted", false);
        }
    }

    void ForwardLegacyRadio()
    {
        if (!LegacyHasRadio()) return;
        int index = Read("trackIndex", -1);
        if (index != legacyTrackIndex)
        {
            FieldInfo field = gameFields["availableTracks"];
            int count = ((ICollection)field.GetValue(game)).Count;
            if (legacyTrackIndex >= 0 && count > 0 && index == Wrap(legacyTrackIndex - 1, count))
                PrevTrack();
            else
                NextTrack();
            legacyTrackIndex = index;
        }
        bool legacyMute = Read("radioMuted", false);
        if (legacyMute != legacyMuted)
        {
            legacyMuted = legacyMute;
            SetMuted(legacyMute);
        }
        SyncLegacyHud();
    }

    void SyncLegacyHud()
    {
        if (game == null) return;
        Write("currentTrackTitle", CurrentTrackTitle);
        Write("radioMuted", muted);
        legacyMuted = muted;
    }

    string CurrentGrindSurface()
    {
        int index = Read("grindIndex", -1);
        FieldInfo field;
        if (index < 0 || game == null || !gameFields.TryGetValue("grinds", out field)) return "metal";
        IList list = field.GetValue(game) as IList;
        if (list == null || index >= list.Count) return "metal";
        object segment = list[index];
        if (segment == null) return "metal";
        if (grindLabelField == null) grindLabelField = FindField(segment.GetType(), "label");
        string label = grindLabelField != null ? grindLabelField.GetValue(segment) as string : null;
        if (string.IsNullOrEmpty(label)) return "metal";
        label = label.ToLowerInvariant();
        foreach (string concrete in new[] { "concrete", "ledge", "curb", "asphalt", "stone" })
            if (label.Contains(concrete)) return "concrete";
        return "metal";
    }

    void ObserveGame()
    {
        float speed = Read("speed", 0f);
        float vy = Read("vy", 0f);
        float boost = Read("boostLeft", 0f);
        float trick = Read("trickT", 0f);
        int combo = Read("comboCount", 0);
        int total = Read("totalScore", 0);
        int cans = Read("cans", 0);
        int grindStep = Read("grindStep", 0);
        bool grinding = Read("grinding", false);
        bool wallriding = Read("wallriding", false);
        bool poling = Read("poling", false);
        string diag = Read("diag", "");

        if (observed && !pauseActive)
        {
            bool upward = vy > 3f && vy > previousVy + 2f;
            if (diag == "frame boost" && (previousDiag != "frame boost" || upward))
                PlayGrindBoost();
            else if (upward)
            {
                if (previousGrinding || previousWallriding || diag == "pole pop")
                    PlayTrickPop();
                else
                    PlayJump();
            }

            if (boost > previousBoost + 0.1f) PlayBoost();

            bool newTrick = trick > previousTrickTime + 0.01f;
            if (combo > previousCombo)
            {
                PlayTrickPop();
                PlayTrickComboHit(combo);
                if (combo > 1) PlayComboUp(combo);
            }
            else if ((grinding || wallriding) && (newTrick || grindStep != previousGrindStep))
            {
                PlayTrickPop();
            }

            if (total > previousTotal) PlayTrickComplete();
            if (cans > previousCans) PlaySprayRattle();
        }

        UpdateGrind(!pauseActive && grinding, speed, grinding ? CurrentGrindSurface() : "metal");
        UpdateWallride(!pauseActive && wallriding, speed);
        UpdatePoleSpiral(!pauseActive && poling, speed);

        previousVy = vy;
        previousBoost = boost;
        previousTrickTime = trick;
        previousCombo = combo;
        previousTotal = total;
        previousCans = cans;
        previousGrindStep = grindStep;
        previousDiag = diag;
        previousGrinding = grinding;
        previousWallriding = wallriding;
        observed = true;
    }

    static float Db(float db)
    {
        return Mathf.Pow(10f, db / 20f);
    }

    void OnDestroy()
    {
        if (duplicate || !initialized) return;
        StopAllCoroutines();
        foreach (UnityWebRequest request in requests)
        {
            request.Abort();
            request.Dispose();
        }
        requests.Clear();
        RestoreLegacyMusic();
        ReleaseMusic();
        for (int i = 0; i < 2; i++) ReleaseAmbient(i);
        foreach (AudioClip clip in clips.Values)
            if (clip != null) Destroy(clip);
        clips.Clear();
        if (Instance == this) Instance = null;
        initialized = false;
    }
}
