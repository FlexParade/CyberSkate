#pragma once
#include "../Math/Vector3.h"
#include "../../Game/Demo/StreetDemo.h"
#include <string>

namespace CyberSkate
{
enum class Key
{
    Forward,
    Back,
    Left,
    Right,
    Jump,
    Trick,
    Grind,
    Spray,
    AutoTrick,
    Stance,
    Gear,
    Quit
};

class Renderer
{
  public:
    Renderer();
    ~Renderer();
    void Initialize();
    void BeginFrame();
    void Draw();
    void EndFrame();
    bool Open(int width, int height, const char* title);
    void Close();
    bool IsOpen() const;
    bool WantsClose() const;
    bool IsDown(Key key) const;
    void Pump();
    void DrawStreet(const DemoFrame& frame, const std::string& mission, const std::string& objective,
                    const std::string& hud);

  private:
    bool open;
    bool closeRequested;
    int width;
    int height;
    void* display;
    unsigned long window;
    void* gc;
    unsigned long held[16];
    int heldCount;
    void Remember(unsigned long key, bool down);
};
} // namespace CyberSkate
