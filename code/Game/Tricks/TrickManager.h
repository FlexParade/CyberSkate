#pragma once
#include "TrickDatabase.h"
#include <string>

namespace CyberSkate
{
// TrickFlow.txt: Trick Input -> Trick Manager -> Animation Controller -> clip -> Landing Check.
class TrickManager
{
  public:
    TrickManager();
    void Update();
    void Update(float dt);
    void PerformTrick(TrickData trick);
    bool HasActiveTrick() const;
    const TrickData& GetActiveTrick() const;
    float GetTrickTime() const;
    int GetPerformedCount() const;
    void Land();

  private:
    TrickDatabase database;
    TrickData active{};
    bool hasActive = false;
    float trickTime = 0.0f;
    int performed = 0;
};
} // namespace CyberSkate
