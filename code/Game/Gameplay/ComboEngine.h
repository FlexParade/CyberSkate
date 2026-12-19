#pragma once
// Combo chaining: every landed trick adds to the combo pot (base x difficulty x
// repeat-decay); multiplier = number of tricks in the chain (cap 10). The pot x
// multiplier is BANKED when the ground window expires and LOST on a bail.
#include "GameplayEvents.h"
#include <string>
#include <vector>

namespace CyberSkate
{
namespace Gameplay
{
struct ComboTuning
{
    double window = 5.0;     // seconds of plain ground riding before the combo banks
    int maxMultiplier = 10;
    double repeatDecay = 0.25; // each repeat of the same trick in a chain -25%
    double minDecay = 0.25;
};

class ComboEngine
{
  public:
    explicit ComboEngine(EventLog* log = nullptr);
    void SetLog(EventLog* log) { this->log = log; }
    // returns points added to the pot
    long Add(const std::string& name, int base, double difficulty);
    // canDecay: rider is rolling on the ground (not manual / grind / air / wall)
    void Tick(double dt, bool canDecay);
    long Bank();
    long Bail();
    long Live() const { return pot * multiplier; }
    bool active = false;
    int count = 0;
    long pot = 0;
    int multiplier = 1;
    double timer = 0.0;
    std::string line;
    std::vector<std::string> names;
    long score = 0;     // banked total
    long best = 0;      // best single bank this session
    long lastBanked = 0;
    ComboTuning tuning;

  private:
    void Reset();
    EventLog* log;
};
} // namespace Gameplay
} // namespace CyberSkate
