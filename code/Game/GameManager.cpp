#include "GameManager.h"

namespace CyberSkate
{
GameManager::GameManager()
{
    loaded = false;
}

void GameManager::Initialize()
{
    LoadDemo();
}

void GameManager::LoadDemo()
{
    demoScene.Load();
    loaded = true;
}

bool GameManager::TagStarterWall()
{
    if (!loaded)
        return false;
    return demoScene.TagStarterWall();
}

void GameManager::Update(float dt)
{
    if (!loaded)
        return;
    player.Update(dt);
    demoScene.Update(dt);
}
} // namespace CyberSkate
