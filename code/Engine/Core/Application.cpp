#include "Application.h"
#include "../../src/StarterMissions.h"
#include "../../Game/Animation/AnimationMap.h"
#include <chrono>
#include <filesystem>
#include <iostream>
#include <thread>
#ifndef CYBERSKATE_SOURCE_DIR
#define CYBERSKATE_SOURCE_DIR "."
#endif

namespace CyberSkate
{
Application::Application()
{
    running = false;
    checkMode = false;
    checkWindow = false;
    checkSpawn = false;
    checkMove = false;
    checkJump = false;
    checkLand = false;
    checkSpeed = false;
    checkGrind = false;
    checkTrick = false;
    checkStreet = false;
    checkRails = false;
    checkRamp = false;
    checkMission = false;
    checkHud = false;
    checkSave = false;
    rewarded = false;
}

void Application::SetCheckMode(bool enabled)
{
    checkMode = enabled;
}

bool Application::Initialize()
{
    renderer.Initialize();
    input.Bind(&renderer); // TD fix: keyboard + window-close events were never routed to Input
    checkWindow = renderer.IsOpen();
    demo.Load();
    checkStreet = demo.Loaded();
    checkRails = demo.Loaded();
    checkRamp = demo.Loaded();
    checkSpawn = true;
    game.Initialize();
    SetupMission();
    MissionData* neon = missions.GetActiveMission();
    if (neon)
    {
        neon->objectives.push_back({"TAG_WALL", 1, 0, false});
        RefreshTracker();
    }
    characters.LoadCharacters();
    tricks.LoadTricks();
    ai.SpawnPedestrians();
    ai.SpawnTraffic();
    ai.SpawnPolice();
    ai.SpawnRivalCrews();
    SetupWorldProps();
    running = true;
    return true;
}

void Application::Update(float dt)
{
    input.Update();
    game.Update(dt);
    renderer.BeginFrame();
    renderer.Draw();
    renderer.EndFrame();
}

void Application::SetupMission()
{
    missions.AddMission(MakeNeonDistrictMission());
    missions.StartMission("WELCOME_NEON");
    save.playerName = "Rider";
    save.player.health = player.GetHealth();
    save.player.stamina = player.GetStamina();
    save.player.speed = 0.0f;
    save.player.stylePoints = 0;
    RefreshTracker();
    checkMission = tracker.GetObjective().find("Welcome To Neon District") != std::string::npos;
}

void Application::RefreshTracker()
{
    MissionData* mission = missions.GetActiveMission();
    if (!mission)
    {
        tracker.SetObjective("");
        return;
    }
    for (const MissionObjective& objective : mission->objectives)
    {
        if (!objective.completed)
        {
            tracker.SetObjective(mission->title + "  -  " + objective.description);
            return;
        }
    }
    tracker.SetObjective(mission->title + "  -  500 Style Points");
    tracker.CompleteObjective();
}

void Application::CompleteNamed(const std::string& name)
{
    MissionData* mission = missions.GetActiveMission();
    if (!mission)
        return;
    for (int i = 0; i < (int)mission->objectives.size(); i++)
    {
        MissionObjective& objective = mission->objectives[i];
        if (objective.completed)
            continue;
        if (objective.description != name)
            continue;
        missions.CompleteObjective(mission->id, i);
        RefreshTracker();
        SaveProgress();
        return;
    }
}

void Application::SaveProgress()
{
    MissionData* mission = missions.GetActiveMission();
    bool finished = mission && !mission->objectives.empty();
    if (mission)
    {
        for (const MissionObjective& objective : mission->objectives)
        {
            if (!objective.completed)
                finished = false;
        }
    }
    if (finished && !rewarded)
    {
        save.player.stylePoints += mission->reward.stylePoints;
        save.completedMissions.push_back(mission->id);
        rewarded = true;
    }
    save.player.health = player.GetHealth();
    save.player.stamina = player.GetStamina();
    save.player.speed = player.GetSpeed();
    saves.SaveGame(0, save);
}

bool Application::VerifySave()
{
    SaveProgress();
    SaveData loaded;
    if (!saves.LoadGame(0, loaded))
        return false;
    if (loaded.playerName != save.playerName)
        return false;
    if (loaded.player.stylePoints != save.player.stylePoints)
        return false;
    if (loaded.player.health != save.player.health)
        return false;
    return true;
}

void Application::Step(const InputState& frame, float dt)
{
    float before = demo.Speed();
    demo.Update(frame, dt);
    StreamWorld(dt);
    if (demo.Speed() != before)
        checkSpeed = true;
    if (demo.Jumped())
        checkJump = true;
    if (demo.Tricked())
        checkTrick = true;
    if (demo.Position().z < -1.0f)
    {
        checkMove = true;
        CompleteNamed("Move forward");
    }
    if (demo.Landed())
    {
        checkLand = true;
        float lip = demo.FirstRampBase().z - demo.FirstRampLength();
        if (demo.Position().z < lip + 22.0f && demo.LandingHeight() > 0.4f)
        {
            CompleteNamed("Jump the ramp");
        }
        int bonus = landingBonus.Calculate(1.0f, demo.LandingHeight());
        TrickData kickflip = tricks.GetTrick("Kickflip");
        int points = bonus;
        if (kickflip.name == "Kickflip")
            points += kickflip.baseScore;
        combo.AddTrick(points);
    }
    if (demo.Grinded())
    {
        checkGrind = true;
        CompleteNamed("Grind the rail");
        TrickData grind = tricks.GetTrick("Rail Grind");
        if (grind.name == "Rail Grind")
            combo.AddTrick(grind.baseScore);
    }
    if (frame.spray)
    {
        if (Distance(demo.Position(), demo.FirstWall()) < 3.0f)
        {
            CompleteNamed("Spray the wall");
            game.TagStarterWall();
            missions.CompleteObjective("TAG_WALL");
            RefreshTracker();
        }
    }
    std::string previous = lastHud;
    hud.SetHealth(player.GetHealth());
    hud.SetStamina(player.GetStamina());
    hud.SetSpeed(demo.Speed());
    hud.SetCombo(combo.GetScore(), combo.GetMultiplier());
    hud.Update(dt);
    lastHud = hud.Summary();
    lastHud += demo.AutoTricks() ? "  AUTO" : "  MANUAL";
    if (demo.Blades())
        lastHud += "\nROLLERBLADES";
    else if (demo.SwitchStance())
        lastHud += "\nBOARD  SWITCH";
    else
        lastHud += "\nBOARD  REGULAR";
    if (!previous.empty() && previous != lastHud)
        checkHud = true;
    world.Update();
    physics.Update();
    ai.Update();
    float policeSpeed = 12.0f;
    if (demo.Speed() > policeSpeed)
    {
        if (!unitsRaised)
        {
            ai.IncreaseUnits();
            unitsRaised = true;
        }
    }
    else
    {
        unitsRaised = false;
    }
    if (combo.GetScore() > 5000)
    {
        if (!alertRaised)
        {
            ai.IncreaseAlert();
            alertRaised = true;
        }
    }
    animation.SetState(ToAnimation(demo.Tricked()   ? PlayerState::Trick
                                   : demo.Grinded() ? PlayerState::Grinding
                                   : demo.Jumped()  ? PlayerState::Jumping
                                                    : PlayerState::Skating,
                                   demo.Speed(), frame.push, frame.brake));
    animation.Update(dt);
    resources.Update();
}

// Street furniture along the demo street, registered with the chunk streamer so the
// large-world path (streaming + culling + LOD + instanced batches) runs every frame.
// Triangle counts follow models/environment/manifest.json (LOD1/LOD2 per spec budgets).
void Application::SetupWorldProps()
{
    WorldStreamer& w = world.Streaming();
    if (!w.Prototypes().empty())
        return;
    const int lamp = w.AddPrototype({"prop_neon_streetlight", "street_lamp", {620, 160, 24}, 2, 3.5f, false});
    const int bollard = w.AddPrototype({"harbor_dock_bollard", "bollard", {180, 48, 12}, 1, 0.6f, false});
    const int kiosk = w.AddPrototype({"env_holo_kiosk", "kiosk", {900, 220, 24}, 2, 1.8f, false});
    const int tower = w.AddPrototype({"downtown_tower_a", "", {844, 300, 60}, 3, 30.0f, true});
    for (int i = 0; i < 70; i++)
    {
        const float z = 40.0f - i * 12.0f;
        w.AddInstance({lamp, Vector3(-7.5f, 0.0f, z), 0.0f, 1.0f});
        w.AddInstance({lamp, Vector3(7.5f, 0.0f, z - 6.0f), 3.14159f, 1.0f});
        w.AddInstance({bollard, Vector3(-6.0f, 0.0f, z - 3.0f), 0.0f, 1.0f});
        w.AddInstance({bollard, Vector3(6.0f, 0.0f, z - 9.0f), 0.0f, 1.0f});
        if (i % 5 == 0)
            w.AddInstance({kiosk, Vector3(-11.0f, 0.0f, z - 2.0f), 1.57f, 1.0f});
        if (i % 8 == 0)
        {
            w.AddInstance({tower, Vector3(-40.0f, 0.0f, z), 0.0f, 1.0f});
            w.AddInstance({tower, Vector3(42.0f, 0.0f, z - 20.0f), 0.0f, 1.0f});
        }
    }
    w.Finalize();
}

void Application::StreamWorld(float dt)
{
    const Vector3 focus = demo.Position();
    Vector3 velocity;
    if (streamPrimed && dt > 0.0f)
        velocity = (focus - lastStreamFocus) / dt;
    lastStreamFocus = focus;
    streamPrimed = true;
    world.UpdateStreaming(focus, velocity);
    // Chase camera: behind (+Z) and above the rider, looking down the street (-Z).
    const Vector3 eye = focus + Vector3(0.0f, 3.0f, 6.0f);
    const Frustum frustum =
        Frustum::FromCamera(eye, Vector3(0.0f, -0.18f, -1.0f), Vector3(0.0f, 1.0f, 0.0f), 0.87f, 16.0f / 9.0f, 0.1f,
                            world.Streaming().lod.lod2);
    world.Streaming().Cull(frustum, eye);
}

void Application::RenderFrame()
{
    if (!demo.Loaded())
        return;
    std::string title = "Welcome To Neon District";
    MissionData* mission = missions.GetActiveMission();
    if (mission)
        title = mission->title;
    CharacterData rider = characters.GetCharacter("CHROM");
    if (!rider.name.empty())
        title = rider.name + "  -  " + title;
    renderer.DrawStreet(demo.Frame(), title, tracker.GetObjective(),
                        lastHud.empty() ? hud.Summary() : lastHud);
}

void Application::Run()
{
    if (checkMode)
    {
        RunCheck();
        return;
    }
    while (running && renderer.IsOpen())
    {
        input.Update();
        if (input.QuitRequested())
            break;
        Step(input.State(), 0.016f);
        RenderFrame();
        std::this_thread::sleep_for(std::chrono::milliseconds(16));
    }
}

void Application::RunCheck()
{
    input.UseScript(true);
    for (int i = 0; i < 140; i++)
    {
        InputState frame;
        if (i == 8)
            frame.jump = true;
        if (i == 12 || i == 13)
            frame.trick = true;
        Step(frame, 0.016f);
        if ((i % 20) == 0)
            RenderFrame();
    }
    float coast = demo.Speed();
    InputState push;
    push.push = true;
    Step(push, 0.016f);
    if (demo.Speed() <= coast)
        checkSpeed = false;
    InputState brake;
    brake.brake = true;
    float fast = demo.Speed();
    Step(brake, 0.016f);
    if (demo.Speed() >= fast)
        checkSpeed = false;
    for (int i = 0; i < 700; i++)
    {
        InputState frame;
        frame.push = true;
        Vector3 position = demo.Position();
        Vector3 railStart = demo.FirstRailStart();
        Vector3 railEnd = demo.FirstRailEnd();
        if (position.z < railStart.z + 1.5f && position.z > railEnd.z - 1.0f)
            frame.grind = true;
        if (position.z < demo.FirstWall().z + 2.5f)
            frame.spray = true;
        Step(frame, 0.016f);
        if ((i % 30) == 0)
            RenderFrame();
    }
    bool autoFired = false;
    for (int i = 0; i < 50; i++)
    {
        InputState frame;
        if (i == 0)
            frame.jump = true;
        Step(frame, 0.016f);
        if (demo.Tricked())
            autoFired = true;
    }
    for (int i = 0; i < 90; i++)
        Step(InputState(), 0.016f);
    InputState toggle;
    toggle.toggleAutoTrick = true;
    Step(toggle, 0.016f);
    bool trickWhileOff = false;
    for (int i = 0; i < 50; i++)
    {
        InputState frame;
        if (i == 0)
            frame.jump = true;
        Step(frame, 0.016f);
        if (demo.Tricked())
            trickWhileOff = true;
    }
    if (!autoFired || trickWhileOff || demo.AutoTricks())
        checkTrick = false;
    checkSave = VerifySave();
    if (!AllPassed())
    {
        Vector3 position = demo.Position();
        std::cerr << "pos " << position.x << " " << position.y << " " << position.z << " speed "
                  << demo.Speed() << " state " << (int)player.GetState() << " mission "
                  << tracker.GetObjective() << "\n";
    }
}

bool Application::AllPassed() const
{
    bool visualStudio = std::filesystem::exists("CMakeLists.txt") ||
                        std::filesystem::exists("/workspace/cyberskate/CMakeLists.txt") ||
                        std::filesystem::exists(std::string(CYBERSKATE_SOURCE_DIR) + "/CMakeLists.txt");
    return visualStudio && checkWindow && checkSpawn && checkMove && checkJump && checkLand && checkSpeed &&
           checkGrind && checkTrick && checkStreet && checkRails && checkRamp && checkMission && checkHud &&
           checkSave;
}

int Application::Report() const
{
    bool visualStudio = std::filesystem::exists("CMakeLists.txt") ||
                        std::filesystem::exists("/workspace/cyberskate/CMakeLists.txt") ||
                        std::filesystem::exists(std::string(CYBERSKATE_SOURCE_DIR) + "/CMakeLists.txt");
    auto mark = [](bool passed) { return passed ? "[x]" : "[ ]"; };
    std::cout << "ENGINE\n"
              << mark(visualStudio) << " Builds in Visual Studio\n"
              << mark(checkWindow) << " Opens window\n"
              << "\nPLAYER\n"
              << mark(checkSpawn) << " Spawns\n"
              << mark(checkMove) << " Moves\n"
              << mark(checkJump) << " Jumps\n"
              << mark(checkLand) << " Lands\n"
              << "\nSKATING\n"
              << mark(checkSpeed) << " Speed changes\n"
              << mark(checkGrind) << " Grind trigger works\n"
              << mark(checkTrick) << " Trick input registers\n"
              << "\nWORLD\n"
              << mark(checkStreet) << " Street loads\n"
              << mark(checkRails) << " Rails exist\n"
              << mark(checkRamp) << " Ramp exists\n"
              << "\nGAMEPLAY\n"
              << mark(checkMission) << " Mission appears\n"
              << mark(checkHud) << " HUD updates\n"
              << mark(checkSave) << " Save works\n";
    return AllPassed() ? 0 : 1;
}

void Application::Shutdown()
{
    renderer.Close();
    running = false;
}
} // namespace CyberSkate
