#include "ComboEngine.h"
#include <cmath>

namespace CyberSkate
{
namespace Gameplay
{
ComboEngine::ComboEngine(EventLog* l) : log(l) {}

void ComboEngine::Reset()
{
    active = false;
    count = 0;
    pot = 0;
    multiplier = 1;
    timer = 0.0;
    line.clear();
    names.clear();
}

long ComboEngine::Add(const std::string& name, int base, double difficulty)
{
    if (!active)
    {
        Reset();
        active = true;
        if (log)
            log->Emit(Ev::ComboStart, name, 0);
    }
    int repeats = 0;
    for (const std::string& n : names)
        if (n == name)
            repeats++;
    double decay = 1.0 - tuning.repeatDecay * repeats;
    if (decay < tuning.minDecay)
        decay = tuning.minDecay;
    long pts = std::lround(base * difficulty * decay);
    pot += pts;
    count++;
    multiplier = count < tuning.maxMultiplier ? count : tuning.maxMultiplier;
    names.push_back(name);
    line = line.empty() ? name : line + " \xE2\x86\x92 " + name;
    timer = tuning.window;
    if (log)
    {
        log->Emit(Ev::Trick, name, (double)pts);
        log->Emit(Ev::ComboExtend, name, (double)multiplier);
    }
    return pts;
}

void ComboEngine::Tick(double dt, bool canDecay)
{
    if (!active || !canDecay)
        return;
    timer -= dt;
    if (timer <= 0.0)
        Bank();
}

long ComboEngine::Bank()
{
    if (!active)
        return 0;
    long banked = pot * multiplier;
    score += banked;
    lastBanked = banked;
    if (log)
        log->Emit(Ev::ComboBanked, line, (double)banked);
    if (banked > best)
    {
        best = banked;
        if (log)
            log->Emit(Ev::NewBest, "", (double)banked);
    }
    Reset();
    return banked;
}

long ComboEngine::Bail()
{
    long lost = active ? pot * multiplier : 0;
    if (active && log)
        log->Emit(Ev::ComboLost, line, (double)lost);
    if (log)
        log->Emit(Ev::Bail, "", (double)lost);
    Reset();
    return lost;
}
} // namespace Gameplay
} // namespace CyberSkate
