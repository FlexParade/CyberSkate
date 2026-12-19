// Gameplay scenario runner (C++ side of the C++ <-> WebDemo parity check).
// Usage: scenario_runner <scenario.txt>   -> prints a deterministic trace to stdout.
// The WebDemo twin is WebDemo/tests/scenarioRunner.ts; both traces must match.
#include "../../Game/Gameplay/GameplaySession.h"
#include <cmath>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <memory>
#include <sstream>
#include <string>

using namespace CyberSkate::Gameplay;

static std::string Rest(std::istringstream& in)
{
    std::string rest;
    std::getline(in, rest);
    size_t s = rest.find_first_not_of(' ');
    return s == std::string::npos ? "" : rest.substr(s);
}

static std::string Num(double v)
{
    char buf[64];
    std::snprintf(buf, sizeof(buf), "%.3f", v);
    std::string s = buf;
    if (s == "-0.000")
        s = "0.000";
    return s;
}

struct Runner
{
    std::unique_ptr<GameplaySession> session = std::make_unique<GameplaySession>(1337u);
    RiderSnapshot rider;
    GameplayInput input;

    void Flush()
    {
        for (const GameplayEvent& e : session->DrainEvents())
            std::cout << Num(e.time) << " " << e.type << " [" << e.id << "] " << Num(e.value) << "\n";
    }
    void Factions()
    {
        const FactionSystem& f = session->factions;
        std::cout << "FACTIONS squads=" << f.squads.size() << " instanced=" << f.InstancedMemberCount() << "\n";
        for (const RivalSquad& sq : f.squads)
        {
            std::cout << "SQUAD " << sq.faction->name << " state=" << SquadStateName(sq.state)
                      << " hostility=" << Num(sq.hostility) << " rep=" << sq.factionRep
                      << " challenge=" << CyberSkate::FactionChallengeName(sq.faction->challenge);
            for (int m = 0; m < CyberSkate::SquadSize; m++)
            {
                const SquadMember& mem = sq.members[m];
                std::cout << " " << (mem.leader ? "L" : "M") << mem.instanceIndex << "=(" << Num(mem.pos.x)
                          << "," << Num(mem.pos.z) << ")";
            }
            std::cout << " leader=" << sq.faction->leaderModel << " member=" << sq.faction->instancingGroup << "\n";
        }
    }
    void Frame(double dt)
    {
        session->Update(dt, rider, input);
        Flush();
        if (session->ConsumeBailRequest())
        {
            std::cout << "HOST bail_request\n";
            rider.mode = RiderMode::Ground;
            rider.speed *= 0.35;
        }
        if (session->ConsumeRespawnRequest())
        {
            std::cout << "HOST respawn\n";
            rider.pos = GVec(0, 0, 6);
            rider.speed = 0;
            rider.mode = RiderMode::Ground;
        }
    }
    void Dump()
    {
        HudState h = session->Hud();
        std::cout << "HUD score=" << h.score << " pot=" << h.comboPot << " x" << h.multiplier
                  << " paint=" << Num(h.paint) << " heat=" << h.heat << " rep=" << h.rep << "("
                  << h.repTier << ") money=" << h.money << " territory=" << Num(h.territory)
                  << " district=" << h.district << " mission=\"" << h.mission << "\" time="
                  << Num(h.missionTime) << " balance=" << Num(h.balance) << "\n";
    }
    void Line(const std::string& line)
    {
        std::istringstream in(line);
        std::string cmd;
        in >> cmd;
        if (cmd.empty() || cmd[0] == '#')
            return;
        if (cmd == "seed")
        {
            unsigned s;
            in >> s;
            session = std::make_unique<GameplaySession>(s);
        }
        else if (cmd == "district")
            session->EnterDistrict(Rest(in));
        else if (cmd == "mission")
        {
            std::string id = Rest(in);
            std::cout << "HOST start " << id << " " << (session->StartMission(id) ? "ok" : "refused") << "\n";
        }
        else if (cmd == "rider")
        {
            std::string mode;
            in >> rider.pos.x >> rider.pos.y >> rider.pos.z >> rider.speed >> mode;
            rider.mode = RiderModeFromName(mode);
        }
        else if (cmd == "mode")
        {
            std::string mode;
            in >> mode;
            rider.mode = RiderModeFromName(mode);
        }
        else if (cmd == "input")
        {
            int spray = 0;
            in >> input.steer >> spray;
            input.spray = spray != 0;
        }
        else if (cmd == "trick")
        {
            int base;
            double diff;
            in >> base >> diff;
            std::cout << "HOST trick " << session->AddTrick(Rest(in), base, diff) << "\n";
        }
        else if (cmd == "trickid")
            std::cout << "HOST trick " << session->AddTrickById(Rest(in)) << "\n";
        else if (cmd == "land")
        {
            int base, popped;
            double spin, speed;
            in >> base >> spin >> popped >> speed;
            LandingResult r = session->Land(Rest(in), base, spin, popped != 0, speed);
            std::cout << "HOST land bail=" << (r.bail ? 1 : 0) << " name=\"" << r.name << "\" base=" << r.base << "\n";
        }
        else if (cmd == "bail")
            session->Bail("host");
        else if (cmd == "race")
        {
            std::string id = Rest(in);
            std::cout << "HOST race " << id << " " << (session->rivals.StartRace(id, session->log) ? "ok" : "refused") << "\n";
        }
        else if (cmd == "run")
        {
            int n;
            double dt;
            in >> n >> dt;
            for (int i = 0; i < n; i++)
                Frame(dt);
        }
        else if (cmd == "goto")
        {
            double x, z, speed, dt;
            in >> x >> z >> speed >> dt;
            rider.speed = speed;
            for (int guard = 0; guard < 100000; guard++)
            {
                double dx = x - rider.pos.x;
                double dz = z - rider.pos.z;
                double d = std::hypot(dx, dz);
                double step = speed * dt;
                if (d <= step)
                {
                    rider.pos.x = x;
                    rider.pos.z = z;
                    Frame(dt);
                    break;
                }
                rider.pos.x += dx / d * step;
                rider.pos.z += dz / d * step;
                Frame(dt);
            }
        }
        else if (cmd == "dump")
            Dump();
        else if (cmd == "factions")
            Factions();
        else if (cmd == "hostility")
        {
            std::string id;
            double h;
            in >> id >> h;
            if (RivalSquad* sq = session->factions.Find(id))
                sq->hostility = h;
            const std::vector<CyberSkate::FactionData>& all = CyberSkate::RivalFactions();
            for (size_t i = 0; i < all.size() && i < session->factions.hostility.size(); i++)
                if (all[i].name == id)
                    session->factions.hostility[i] = h;
        }
        Flush();
    }
};

int main(int argc, char** argv)
{
    if (argc < 2)
    {
        std::cerr << "usage: scenario_runner <scenario.txt>\n";
        return 2;
    }
    std::ifstream file(argv[1]);
    if (!file)
    {
        std::cerr << "cannot open " << argv[1] << "\n";
        return 2;
    }
    Runner runner;
    runner.Flush();
    std::string line;
    while (std::getline(file, line))
        runner.Line(line);
    return 0;
}
