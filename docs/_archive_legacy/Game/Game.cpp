// Game/Game.cpp
#include "Game.h"
#include "../src/StarterMissions.h"

namespace CyberSkate
{

Game::Game()
{
    stylePoints = 0;
    playing = false;

    save.playerName = "Rider";
    save.settings.brightness = 1.0f;
    save.settings.masterVolume = 1.0f;
    save.settings.subtitles = false;
    save.settings.colorBlindMode = false;
    save.player.health = 100.0f;
    save.player.stamina = 100.0f;
    save.player.speed = 0.0f;
    save.player.stylePoints = 0;

    controls.Bind(player);
    autosave.Bind(saves, save);
    RegisterContent();
}

void Game::RegisterContent()
{
    RegisterStarterMissions(missions);

    ZoneData downtown;
    downtown.id = "Downtown";
    downtown.displayName = "Downtown";
    downtown.type = ZoneType::Downtown;

    ZoneConnection harborGate;
    harborGate.destinationZone = "Harbor";
    harborGate.entranceID = "harbor_gate";
    downtown.connections.push_back(harborGate);

    SpawnPoint downtownSpawn;
    downtownSpawn.position = Vector3(0.0f, 0.0f, 0.0f);
    downtownSpawn.rotation = 0.0f;
    downtown.spawnPoints.push_back(downtownSpawn);
    zones.AddZone(downtown);

    ZoneData harbor;
    harbor.id = "Harbor";
    harbor.displayName = "Harbor";
    harbor.type = ZoneType::Harbor;

    ZoneConnection downtownGate;
    downtownGate.destinationZone = "Downtown";
    downtownGate.entranceID = "downtown_gate";
    harbor.connections.push_back(downtownGate);

    SpawnPoint harborSpawn;
    harborSpawn.position = Vector3(30.0f, 0.0f, 0.0f);
    harborSpawn.rotation = 0.0f;
    harbor.spawnPoints.push_back(harborSpawn);
    zones.AddZone(harbor);

    GraffitiLocation spot;
    spot.id = "DT_WALL_01";
    spot.position = Vector3(2.0f, 1.0f, -4.0f);
    spot.claimed = false;
    spot.territoryID = 0;
    graffiti.AddLocation(spot);

    tricks.LoadTricks();

    Asset model;
    AssetData info;
    info.id = "rider";
    info.path = "Assets/rider.glb";
    info.type = AssetType::Model;
    model.SetData(info);
    resources.LoadAsset(model);
}

void Game::StartGame()
{
    if(playing)
        return;

    playing = true;
    menu.Hide();
    EnterZone("Downtown");
    missions.StartMission("FIRST_RUN");
    WriteSave();
}

void Game::EnterZone(const std::string& id)
{
    zones.LoadZone(id);

    int index = zones.IndexOf(id);
    if(index >= 0)
        save.currentZone = index;

    population.Clear();
    population.SpawnPedestrians();
    population.SpawnTraffic();
    population.SpawnPolice();
    population.SpawnRivalCrews();

    WriteSave();
    autosave.ZoneChangeSave();
}

void Game::Update(
    float dt,
    const InputState& input
)
{
    if(menu.IsStartRequested())
        StartGame();

    if(!playing || pause.IsOpen())
        return;

    InputState frame = MergeInput(input);

    player.Update(dt, frame);

    if(player.ConsumeLanded())
    {
        int bonus = landingBonus.Calculate(
            player.LandingBalance(),
            player.LandingHeight()
        );
        ScoreTrick("Kickflip", bonus);
    }

    if(player.ConsumeGrind())
        ScoreTrick("Rail Grind", 0);

    if(player.ConsumeWall())
        ScoreTrick("Wall Ride", 0);

    if(player.TaggedRestrictedArea())
    {

        population.BeginChase();

    }

    SyncAnimation(frame);
    animation.Update(dt);
    PushHud(dt);
    population.Update(player.GetSpeed(), dt);

    float policeSpeed = 12.0f;

    if(player.GetSpeed() > policeSpeed)
    {

        if(!unitsRaised)
        {

            population.IncreaseUnits();

            unitsRaised = true;

        }

    }
    else
    {

        unitsRaised = false;

    }


    if(combo.GetScore() > 5000)
    {

        if(!alertRaised)
        {

            population.IncreaseAlert();

            alertRaised = true;

        }

    }
    zones.Update();
    resources.Update();
    WriteSave();
}

InputState Game::MergeInput(const InputState& device)
{
    InputState latched = controls.ConsumeInput();
    InputState frame = device;

    frame.jump = frame.jump || latched.jump;
    frame.push = frame.push || latched.push;
    frame.brake = frame.brake || latched.brake;
    frame.grind = frame.grind || latched.grind;
    frame.endGrind = frame.endGrind || latched.endGrind;
    frame.wallRide = frame.wallRide || latched.wallRide;
    frame.endWallRide = frame.endWallRide || latched.endWallRide;
    frame.manual = frame.manual || latched.manual;
    frame.trick = frame.trick || latched.trick;
    frame.toggleAutoTrick =
        frame.toggleAutoTrick || latched.toggleAutoTrick;
    frame.boost = frame.boost || latched.boost;
    frame.crash = frame.crash || latched.crash;

    if(frame.steer == 0.0f)
        frame.steer = latched.steer;

    return frame;
}

void Game::ScoreTrick(
    const std::string& trickId,
    int bonus
)
{
    int points = bonus;

    TrickData trick = tricks.GetTrick(trickId);

    if(trick.name == trickId)
        points += trick.baseScore;

    combo.AddTrick(points);
    AdvanceTrickObjective();
}

void Game::AdvanceTrickObjective()
{
    MissionData* mission = missions.GetActiveMission();
    if(!mission)
        return;

    if(mission->state != MissionState::Active)
        return;

    for(int i = 0; i < (int)mission->objectives.size(); i++)
    {
        MissionObjective& objective =
            mission->objectives[i];

        if(objective.completed)
            continue;

        if(objective.description.find("trick") == std::string::npos)
            continue;

        objective.currentAmount += 1;

        if(objective.currentAmount >= objective.requiredAmount)
            missions.CompleteObjective(mission->id, i);

        break;
    }

    bool allDone = !mission->objectives.empty();
    for(const MissionObjective& objective : mission->objectives)
    {
        if(!objective.completed)
            allDone = false;
    }

    if(allDone)
        FinishMission(mission->id);
}

void Game::FinishMission(const std::string& id)
{
    MissionData* mission = missions.FindMission(id);
    if(!mission)
        return;

    if(mission->state == MissionState::Completed)
        return;

    int money = mission->reward.money;
    int reputation = mission->reward.reputation;
    int points = mission->reward.stylePoints;
    std::string unlock = mission->reward.unlockCharacter;

    missions.CompleteMission(id);

    save.money += money;
    save.reputation += reputation;
    stylePoints += points;
    save.completedMissions.push_back(id);

    bool numeric = !unlock.empty();
    for(char c : unlock)
    {
        if(c < '0' || c > '9')
            numeric = false;
    }

    if(numeric)
    {
        int character = 0;
        for(char c : unlock)
            character = character * 10 + (c - '0');

        save.unlockedCharacters.push_back(character);
        save.characters.unlocked.push_back(character);
    }

    tracker.CompleteObjective();
    WriteSave();
    autosave.MissionCompleteSave();
}

bool Game::TagGraffiti(
    const std::string& id,
    int
)
{
    if(!graffiti.Spray(id))
        return false;

    GraffitiReward reward;
    reward.money = 100;
    reward.reputation = 10;
    reward.stylePoints = 25;

    save.money += reward.money;
    save.reputation += reward.reputation;
    stylePoints += reward.stylePoints;
    save.capturedTerritories.push_back(id);

    WriteSave();
    autosave.CheckpointSave();
    return true;
}

void Game::WriteSave()
{
    save.player.health = player.GetHealth();
    save.player.stamina = player.GetStamina();
    save.player.speed = player.GetSpeed();
    save.player.stylePoints = stylePoints;
    save.characters.unlocked = save.unlockedCharacters;
}

void Game::PushHud(float dt)
{
    hud.SetHealth(player.GetHealth());
    hud.SetStamina(player.GetStamina());
    hud.SetSpeed(player.GetSpeed());
    hud.SetCombo(
        combo.GetScore(),
        combo.GetMultiplier()
    );
    hud.Update(dt);

    std::string line = "Free skate";
    MissionData* active = missions.GetActiveMission();

    if(active)
    {
        line = active->title;
        for(const MissionObjective& objective : active->objectives)
        {
            if(!objective.completed)
            {
                line = objective.description;
                break;
            }
        }
    }

    if(line != tracker.GetObjective())
        tracker.SetObjective(line);
}

void Game::SyncAnimation(const InputState& input)
{
    animation.SetState(
        ToAnimation(
            player.GetState(),
            player.GetSpeed(),
            input.push,
            input.brake
        )
    );
}

void Game::OpenPause()
{
    pause.Open();
}

void Game::ClosePause()
{
    pause.Close();
}

const Player& Game::GetPlayer() const
{
    return player;
}

PlayerController& Game::GetControls()
{
    return controls;
}

int Game::GetScore()
{
    return combo.GetScore();
}

float Game::GetMultiplier()
{
    return combo.GetMultiplier();
}

std::string Game::GetActiveMissionId() const
{
    const MissionData* active = missions.GetActiveMission();
    if(!active)
        return "";

    return active->id;
}

AnimationState Game::GetAnimation()
{
    return animation.GetState();
}

const SaveData& Game::GetSave() const
{
    return save;
}

int Game::GetPedestrianCount() const
{
    return population.GetPedestrianCount();
}

bool Game::IsPlaying() const
{
    return playing;
}

}
