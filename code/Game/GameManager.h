#pragma once
#include "Demo/DemoScene.h"
#include "Player/PlayerController.h"

namespace CyberSkate
{
class GameManager
{
  public:
    GameManager();
    void Initialize();
    void Update(float dt);
    void LoadDemo();
    bool TagStarterWall();

  private:
    DemoScene demoScene;
    PlayerController player;
    bool loaded;
};
} // namespace CyberSkate
