// Smoke test: drives CyberSkate::Game (C++ host) with scripted input and checks the
// gameplay core is wired (tricks -> combo -> missions, HUD state, save sync).
// Build: g++ -std=c++20 <includes> tests/gameplay/game_smoke.cpp -L<build> -lcyberskate_core
#include "../../Game/Game.h"
#include "../../Game/AI/RivalCrewAI.h"
#include "../../Game/Player/CharacterDatabase.h"
#include "../../Game/Player/CharacterRoster.h"
#include "../../Game/World/GameplayStreaming.h"
#include <cstdio>
#include <string>

using namespace CyberSkate;

int main()
{
    Game game;
    game.StartGame();
    int failures = 0;
    auto check = [&](bool ok, const char* what) {
        std::printf("[%s] %s\n", ok ? "x" : " ", what);
        if (!ok)
            failures++;
    };
    check(game.IsPlaying(), "game starts");
    check(game.GetGameplay().missions.activeIndex >= 0, "DT_01 active in gameplay core");
    int tricks = 0, airFrames = 0;
    for (int frame = 0; frame < 1800; frame++)
    {
        InputState in;
        in.push = true;
        in.jump = (frame % 90) == 0;
        in.trick = (frame % 90) == 10;
        in.steer = (frame % 90) > 10 && (frame % 90) < 40 ? 1.0f : 0.0f;
        game.Update(1.0f / 60.0f, in);
        for (const auto& e : game.GetFrameEvents())
            if (e.type == Gameplay::Ev::Trick)
                tricks++;
        if (game.GetGameplay().prevMode == Gameplay::RiderMode::Air)
            airFrames++;
    }
    std::printf("tricks=%d airFrames=%d score=%d hud.mission=\"%s\" money=%d\n", tricks, airFrames,
                game.GetScore(), game.GetGameplayHud().mission.c_str(), game.GetSave().money);
    check(airFrames > 0, "rider leaves the ground");
    check(tricks >= 3, "tricks reach the combo engine");
    check(game.GetGameplay().missions.Find("DT_01")->status == Gameplay::MissionStatus::Completed,
          "DT_01 completes from C++ host input");
    check(game.GetSave().money > 0, "mission reward synced to save");
    // §2E rival faction squads: Downtown hosts neon_phantoms + sky_reapers as 1 leader + 3 instanced
    const PopulationManager& pop = game.GetPopulation();
    check(RivalFactions().size() == 4, "4 distinct rival factions");
    check(pop.GetRivalSquadCount() == 2 && pop.GetRivalLeaderCount() == 2,
          "Downtown spawns 2 faction squads (2 unique leaders)");
    check(pop.GetInstancedRivalMembers() == 6 && pop.GetRivalInstanceBatches() == 2,
          "3 GPU-instanced members per squad, 1 instanced batch per squad");
    bool distinct = true;
    for (const RivalSquadSpawn& sq : pop.GetRivalSquads())
        distinct = distinct && sq.leaderModel != sq.memberModel && !sq.instancingGroup.empty();
    check(distinct, "leader mesh unique, members share one instancing group");
    RivalCrewAI reapers(*FindFaction("volt_vandals"));
    check(reapers.GetMood() == "defend" && reapers.GetSquadSize() == 4 && reapers.GetInstancedMembers() == 3,
          "RivalCrewAI: volt_vandals start defensive, squad 1+3");
    reapers.SetHostility(95);
    check(reapers.GetMood() == "chase", "RivalCrewAI: hostility >= 90 hunts");
    reapers.SetPlayerReputation(3000);
    check(reapers.GetMood() == "respect", "RivalCrewAI: respect at faction respectRep");
    // Roster: 12 riders incl. Zeno #12 (QA P1-1..P1-4)
    CharacterDatabase db;
    db.LoadCharacters();
    CharacterData zeno = db.GetCharacter("zeno");
    check(RosterCount() == 12 && db.Count() == 12, "12-rider roster");
    check(zeno.name == "Zeno" && zeno.tag == "zeno_tag" && zeno.gear.size() == 2 &&
              zeno.gear[0] == EquipmentType::InlineSkates && zeno.gear[1] == EquipmentType::Skateboard &&
              zeno.mesh == "Assets/characters/zeno.glb" && zeno.archetype == "muscular_athletic",
          "Zeno: skates + board, zeno_tag, rig profile, mesh path");
    check(db.GetCharacter("CHROM").name == "Chrom", "legacy CHROM lookup still works");
    check(std::string(EquipmentGearClass(EquipmentType::Broomstaff)) == "broomstaff" &&
              std::string(EquipmentGearClass(EquipmentType::CyberBoard)) == "cyber_board",
          "EquipmentType covers Pod 4 gear classes");
    // Streaming hooks (TECH §1.4 item 4)
    const GameplayStreaming& gs = game.GetStreaming();
    check(gs.RivalLeaderPlacements() == 6 && gs.RivalMemberPlacements() == 18,
          "district placements: 6 squad leaders + 18 instanced members");
    check(gs.LoadedCells() > 0 && gs.ActiveColliders() > 0, "colliders created for streamed-in cells");
    WorldStreamer w;
    GameplayStreaming hooks;
    hooks.Attach(w);
    for (int i = 0; i < 10; i++)
        w.Update(Vector3(0, 0, 0), Vector3(0, 0, 0));
    int downtown = hooks.ActiveColliders();
    for (int i = 0; i < 20; i++)
        w.Update(Vector3(0, 0, -320), Vector3(0, 0, 0));
    check(downtown > 0 && hooks.CollidersReleased() > 0 && hooks.ActiveColliders() > 0,
          "moving Downtown -> Harbor releases Downtown colliders and loads Harbor's");
    std::printf("streaming: downtown=%d released=%d harbor=%d placements=%d\n", downtown,
                hooks.CollidersReleased(), hooks.ActiveColliders(), hooks.PlacementCount());
    return failures == 0 ? 0 : 1;
}
