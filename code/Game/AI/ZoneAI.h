#pragma once

namespace CyberSkate
{
class ZoneAI
{
  public:
    ZoneAI();
    void SetZoneDifficulty(int level);
    int GetDifficulty();
    int PedestrianBudget() const; // pedestrians to keep alive in the zone
    int PoliceBudget() const;     // max chase units in the zone

  private:
    int difficulty;
};
} // namespace CyberSkate
